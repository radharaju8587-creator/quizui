import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import socket from '../socket';
import api from '../api';

const defaultOptions = ['A', 'B', 'C', 'D'];

export default function GameRoomAnswerGrid() {
  const navigate = useNavigate();
  const [competitionName, setCompetitionName] = useState(null);
  const [selected, setSelected] = useState(null);
  const [waiting, setWaiting] = useState(false);
  const [question, setQuestion] = useState(null);
  const [optionsFromApi, setOptionsFromApi] = useState([]);
  const [timerEnd, setTimerEnd] = useState(null);
  const [timerStart, setTimerStart] = useState(null);
  const [timerTotal, setTimerTotal] = useState(null);
  const [remaining, setRemaining] = useState(null);
  const [percentElapsed, setPercentElapsed] = useState(null);
  const intervalRef = useRef(null);
  const [timeUpFlash, setTimeUpFlash] = useState(false);
  const [submissionMsg, setSubmissionMsg] = useState('');
  const [submissionError, setSubmissionError] = useState(false);

  const playBeep = () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = 880;
      o.connect(g);
      g.connect(ctx.destination);
      const now = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.25, now + 0.01);
      o.start(now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      o.stop(now + 0.55);
      // close context after a short delay to free resources
      setTimeout(() => { try { ctx.close(); } catch (e) { /* ignore */ } }, 1000);
    } catch (err) {
      console.warn('beep failed', err);
    }
  };

  useEffect(() => {
    // join the room stored in localStorage (set when participant joins)
    const competitionId = localStorage.getItem('competitionId');
    if (competitionId) {
      (async () => {
        try {
          const comp = await api.getCompetition(competitionId);
          if (comp && comp.title) setCompetitionName(comp.title);
        } catch (e) { /* ignore */ }
      })();
    }
    // try to restore last known question from localStorage for faster display on refresh
    try {
      const stored = localStorage.getItem('currentQuestion');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed) {
          setQuestion(parsed);
          // fetch options if id present
          if (parsed && (parsed.id || parsed.id === 0)) {
            api.listOptionsByQuestion(parsed.id).then(rows => setOptionsFromApi(rows || [])).catch(() => setOptionsFromApi([]));
          }
        }
      }
    } catch (err) {
      // ignore parse errors
    }
    if (competitionId) {
      const participantId = localStorage.getItem('participantId');
      const displayName = localStorage.getItem('displayName');
      const teamId = localStorage.getItem('teamId');
      socket.emit('join', { competitionId, participantId, displayName, teamId });
    }

    socket.on('newQuestion', async (payload) => {
      const q = payload.question || null;
      setQuestion(q);
      try { localStorage.setItem('currentQuestion', JSON.stringify(q)); } catch (e) { }
      setSelected(null);
      setWaiting(false);
      // fetch options for this question from API if id present
      if (q && (q.id || q.id === 0)) {
        try {
          const rows = await api.listOptionsByQuestion(q.id);
          setOptionsFromApi(rows || []);
        } catch (err) {
          console.error('Failed to load options for question', err);
          setOptionsFromApi([]);
        }
      } else {
        setOptionsFromApi([]);
      }
    });

    socket.on('startTimer', (payload) => {
      try {
        const { end, start, seconds } = payload || {};
        const now = Date.now();
        if (!end) return;
        const startVal = start || (end - ((seconds || Math.max(1, Math.ceil((end - now) / 1000))) * 1000));
        const totalSeconds = seconds || Math.max(1, Math.ceil((end - startVal) / 1000));
        setTimerEnd(end);
        setTimerStart(startVal);
        setTimerTotal(totalSeconds);
        // initialize remaining and percent
        const rem = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        setRemaining(rem);
        setPercentElapsed(totalSeconds > 0 ? (100 * (1 - rem / totalSeconds)) : 100);
        // start interval to tick each second
        if (intervalRef.current) clearInterval(intervalRef.current);
        intervalRef.current = setInterval(() => {
          const r = Math.max(0, Math.ceil((end - Date.now()) / 1000));
          setRemaining(r);
          setPercentElapsed(totalSeconds > 0 ? (100 * (1 - r / totalSeconds)) : 100);
          if (r <= 0 && intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
        }, 250);
      } catch (err) {
        console.error('startTimer handler error', err);
      }
    });

    socket.on('submissionSaved', (payload) => {
      try {
        if (!payload) return;
        if (payload.ok) {
          setSubmissionMsg('Answer saved');
          setSubmissionError(false);
          // keep waiting state (answered) until next question
        } else {
          // show error (e.g., duplicate)
          setSubmissionMsg(payload.error || 'Submission failed');
          setSubmissionError(true);
          setWaiting(false); // allow retry or show state
        }
        // clear message after a few seconds
        setTimeout(() => { setSubmissionMsg(''); setSubmissionError(false); }, 4000);
      } catch (err) { console.error('submissionSaved handler', err); }
    });

    return () => {
      socket.off('newQuestion');
      socket.off('startTimer');
      socket.off('submissionSaved');
      if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
    };
  }, []);

  const handleLogout = () => {
    try {
      // clear participant local data
      localStorage.removeItem('competitionId');
      localStorage.removeItem('participantId');
      localStorage.removeItem('displayName');
      localStorage.removeItem('teamId');
      localStorage.removeItem('teamName');
      localStorage.removeItem('currentQuestion');
    } catch (e) { /* ignore */ }
    try { socket.disconnect(); } catch (e) { /* ignore */ }
    // navigate back to join screen
    try { navigate('/participant'); } catch (e) { window.location.href = '/participant'; }
  };

  useEffect(() => {
    if (remaining === 0) {
      playBeep();
      setTimeUpFlash(true);
      const t = setTimeout(() => setTimeUpFlash(false), 900);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [remaining]);

  const handleSelect = (idx) => {
    setSelected(idx);
    setWaiting(true);
    // stop the visual timer for this participant after selecting
    try {
      if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
    } catch (e) { /* ignore */ }
    setRemaining(null);
    setPercentElapsed(null);
    setTimerEnd(null);
    setTimerStart(null);
    setTimerTotal(null);
    // send answer to server and record to API with remaining time
    const competitionId = localStorage.getItem('competitionId');
    const participantId = localStorage.getItem('participantId');
    // determine option id if we have API-fetched options
    const chosenOption = (optionsFromApi && optionsFromApi.length) ? optionsFromApi[idx] : null;
    const optionId = chosenOption ? chosenOption.id : null;
    const questionId = question && (question.id || question.id === 0) ? question.id : null;
    const remainingSeconds = remaining !== null ? Number(remaining) : null;

    // optimistic socket submit for real-time server handling
    socket.emit('submitAnswer', { competitionId, answerIndex: idx, participantId, questionId, optionId, remainingSeconds });

    // persist submission to backend API (if participant exists)
    if (participantId && questionId) {
      (async () => {
        try {
          await api.createSubmission({ participant_id: Number(participantId), question_id: Number(questionId), option_id: optionId ? Number(optionId) : null, remaining_seconds: remainingSeconds });
        } catch (err) {
          //console.error('Failed to save submission', err);
        }
      })();
    }
  };

  const rawOptions = question?.options;
  const options = Array.isArray(rawOptions) ? rawOptions.map(o => (typeof o === 'string' ? o : (o.text || o.label || ''))) : defaultOptions;
  // Prefer API-fetched options (include ids) when available
  const displayOptions = (optionsFromApi && optionsFromApi.length) ? optionsFromApi.map(o => (o.text || o.label || '')) : options;
  const imageUrl = question?.imageUrl || question?.image_url;
  const showImage = imageUrl && String(imageUrl).trim().length > 0;

  return (
    <div
      className="max-w-md mx-auto p-4 bg-white rounded shadow-md flex flex-col items-center"
      style={timeUpFlash ? { boxShadow: '0 0 18px 6px rgba(255,0,0,0.85)', transform: 'scale(1.02)', transition: 'transform .12s ease' } : { transition: 'transform .12s ease' }}
    >
      <div className="w-full flex items-center justify-between mb-4">
        <h2 className="text-xl font-bold">Game Room</h2>
        <button className="btn btn-sm btn-outline-secondary" onClick={handleLogout}>Logout</button>
      </div>
      {question && <div className="mb-3 font-medium text-center">{question.text}</div>}
      {showImage && (
        <div className="flex justify-center w-full mb-4">
          <img src={imageUrl} alt="Question" className="mx-auto rounded max-w-full h-auto object-contain" style={{ maxHeight: 180 }} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-4 w-full mb-6">
        {displayOptions.map((opt, idx) => (
          <button
            key={opt + '_' + idx}
            className={`btn btn-lg btn-outline-primary w-full h-20 text-xl font-bold mb-2 ${selected === idx ? 'active' : ''} ${selected !== null && selected !== idx ? 'disabled' : ''}`}
            disabled={selected !== null}
            onClick={() => handleSelect(idx)}
          >
            {opt}
          </button>
        ))}
      </div>
      {remaining !== null && selected === null && (
        <div className="w-full mb-4">
          <div className="flex items-center justify-between mb-2">
            <div className="text-lg font-semibold">Time Left: {remaining}s</div>
            <div className="text-sm text-gray-600">{Math.round(percentElapsed || 0)}%</div>
          </div>
          <div className="w-full bg-gray-200 rounded h-3 overflow-hidden">
            <div
              className={`h-full transition-all ${remaining <= 5 ? 'bg-red-500 animate-pulse' : 'bg-green-500'}`}
              style={{ width: `${Math.max(0, Math.min(100, percentElapsed || 0))}%` }}
            />
          </div>
        </div>
      )}
      {submissionMsg && (
        <div className={`w-full text-center mt-3 ${submissionError ? 'text-red-600' : 'text-green-600'}`}>{submissionMsg}</div>
      )}
      {waiting && (
        <div className="text-base font-semibold text-yellow-600 text-center">Waiting for next question...</div>
      )}
    </div>
  );
}
