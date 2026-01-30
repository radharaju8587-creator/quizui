import React, { useState, useEffect, useRef } from 'react';
import socket from '../socket';
import api from '../api';


export default function AdminControlRoom() {
  const [status, setStatus] = useState('Waiting');
  const [competitionId, setCompetitionId] = useState('');
  const [savedId, setSavedId] = useState('');
  const [teams, setTeams] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [questions, setQuestions] = useState([]);
  const [selectedQuestionId, setSelectedQuestionId] = useState(null);
  const [selectedQuestion, setSelectedQuestion] = useState(null);
  const [options, setOptions] = useState([]);
  const [timerSeconds, setTimerSeconds] = useState(100);
  const [questionCount, setQuestionCount] = useState(0);
  const [competitionCount, setCompetitionCount] = useState(0);
  const [joinToast, setJoinToast] = useState(null);
  const toastTimer = useRef(null);

  const handleAdminLogout = () => {
    try {
      // clear common local keys used by participant/admin
      localStorage.removeItem('competitionId');
      localStorage.removeItem('participantId');
      localStorage.removeItem('displayName');
      localStorage.removeItem('teamId');
      localStorage.removeItem('teamName');
      localStorage.removeItem('currentQuestion');
    } catch (e) { /* ignore */ }
    try { socket.disconnect(); } catch (e) { /* ignore */ }
    // navigate to admin root
    window.location.href = '/admin';
  };

  const handleSaveId = () => {
    setSavedId(competitionId);
    // join the socket.io room for this competition id
    if (competitionId) socket.emit('join', competitionId);
  };

  useEffect(() => {
    let mounted = true;
    if (!savedId) { setTeams([]); return () => { mounted = false; }; }
    api.listTeams(savedId).then(rows => { if (mounted) setTeams(rows || []); }).catch(err => { console.error(err); if (mounted) setTeams([]); });
    return () => { mounted = false; };
  }, [savedId]);

  const handlePostNext = () => {
    if (!savedId) { alert('Please save a Competition ID first.'); return; }
    if (!selectedQuestion) { alert('Select a question first.'); return; }
    setStatus('Live');
    const payload = {
      competitionId: savedId,
      question: {
        id: selectedQuestion.id,
        text: selectedQuestion.text,
        imageUrl: selectedQuestion.image_url || '',
        options: options.map(o => o.text || o.label || ''),
      }
    };
    console.log('Posting question:', payload);
    socket.emit('postQuestion', payload);
    // reset question count for the newly posted question
    setQuestionCount(0);
    // start a countdown timer for this competition if seconds provided
    if (timerSeconds && Number(timerSeconds) > 0) {
      socket.emit('startTimer', { competitionId: savedId, seconds: Number(timerSeconds) });
    }
    setTimeout(() => setStatus('Waiting'), 2000);
  };

  const handleClearQuestion = async () => {
    if (!selectedQuestion) { alert('Select a question first.'); return; }
    if (!confirm('Clear all submissions for this question?')) return;
    try {
      const resp = await api.clearSubmissionsByQuestion(selectedQuestion.id);
      alert('Cleared submissions: ' + (resp && resp.deleted ? resp.deleted : '0'));
      // notify clients in the room to reset counts/local state
      if (savedId) socket.emit('clearSubmissionsForQuestion', { questionId: selectedQuestion.id, competitionId: savedId });
      setQuestionCount(0);
    } catch (err) { console.error(err); alert('Failed to clear submissions: ' + err.message); }
  };

  const handleRestartCompetition = async () => {
    if (!savedId) { alert('Save a Competition ID first.'); return; }
    if (!confirm('Restart competition and clear all submissions for this competition?')) return;
    try {
      const resp = await api.clearSubmissionsByCompetition(savedId);
      alert('Cleared submissions: ' + (resp && resp.deleted ? resp.deleted : '0'));
      // notify clients in the room to reset counts/local state and clear current question
      socket.emit('clearSubmissionsForCompetition', { competitionId: savedId });
      setCompetitionCount(0);
      setQuestionCount(0);
    } catch (err) { console.error(err); alert('Failed to clear competition submissions: ' + err.message); }
  };

  useEffect(() => {
    let mounted = true;
    if (!selectedQuestion) { setQuestionCount(0); return; }
    api.getSubmissionCountByQuestion(selectedQuestion.id).then(r => { if (mounted) setQuestionCount((r && r.count) || 0); }).catch(() => { if (mounted) setQuestionCount(0); });
    return () => { mounted = false; };
  }, [selectedQuestion]);

  useEffect(() => {
    let mounted = true;
    if (!savedId) { setCompetitionCount(0); return; }
    api.getSubmissionCountByCompetition(savedId).then(r => { if (mounted) setCompetitionCount((r && r.count) || 0); }).catch(() => { if (mounted) setCompetitionCount(0); });
    return () => { mounted = false; };
  }, [savedId]);

  useEffect(() => {
    if (!savedId) return;
    const onSubmission = (payload) => {
      try {
        const { questionId } = payload || {};
        setCompetitionCount(c => (c || 0) + 1);
        if (selectedQuestion && String(selectedQuestion.id) === String(questionId)) {
          setQuestionCount(q => (q || 0) + 1);
        }
      } catch (e) { console.error(e); }
    };
    const onParticipantJoined = async (payload) => {
      try {
        if (!payload) return;
        // refresh teams and competition count
        if (savedId) {
          const rows = await api.listTeams(savedId).catch(() => []);
          setTeams(rows || []);
          const cnt = await api.getSubmissionCountByCompetition(savedId).catch(() => ({ count: 0 }));
          setCompetitionCount((cnt && cnt.count) || 0);
          // show a small transient toast with participant name
          try {
            const name = payload.displayName || payload.display_name || 'Participant';
            setJoinToast(`${name} joined`);
            if (toastTimer.current) clearTimeout(toastTimer.current);
            toastTimer.current = setTimeout(() => setJoinToast(null), 4000);
          } catch (e) { /* ignore toast errors */ }
        }
      } catch (e) { console.error('participantJoined handler', e); }
    };
    const onCleared = (payload) => {
      try {
        if (!payload) return;
        if (payload.competitionId && String(payload.competitionId) === String(savedId)) {
          setCompetitionCount(0);
          setQuestionCount(0);
        } else if (payload.questionId && selectedQuestion && String(payload.questionId) === String(selectedQuestion.id)) {
          setQuestionCount(0);
        }
      } catch (e) { console.error(e); }
    };
    socket.on('submission', onSubmission);
    socket.on('submissionsCleared', onCleared);
    socket.on('participantJoined', onParticipantJoined);
    return () => {
      socket.off('submission', onSubmission);
      socket.off('submissionsCleared', onCleared);
      socket.off('participantJoined', onParticipantJoined);
      if (toastTimer.current) { clearTimeout(toastTimer.current); toastTimer.current = null; }
    };
  }, [savedId, selectedQuestion]);

  useEffect(() => {
    let mounted = true;
    api.listCategories().then(rows => { if (mounted) setCategories(rows || []); }).catch(err => { console.error(err); if (mounted) setCategories([]); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!selectedCategory) { setQuestions([]); setSelectedQuestionId(null); setSelectedQuestion(null); setOptions([]); return; }
    let mounted = true;
    api.listQuestionsByCategory(selectedCategory).then(rows => {
      if (!mounted) return;
      setQuestions(rows || []);
      setSelectedQuestionId(null);
      setSelectedQuestion(null);
      setOptions([]);
    }).catch(err => { console.error(err); if (mounted) setQuestions([]); });
    return () => { mounted = false; };
  }, [selectedCategory]);

  useEffect(() => {
    if (!selectedQuestionId) { setSelectedQuestion(null); setOptions([]); return; }
    let mounted = true;
    const q = questions.find(x => String(x.id) === String(selectedQuestionId));
    setSelectedQuestion(q || null);
    api.listOptionsByQuestion(selectedQuestionId).then(rows => { if (mounted) setOptions(rows || []); }).catch(err => { console.error(err); if (mounted) setOptions([]); });
    return () => { mounted = false; };
  }, [selectedQuestionId, questions]);

  return (
    <div className="max-w-lg mx-auto p-6 bg-white rounded shadow-md">
      {joinToast && (
        <div className="fixed top-4 right-4 z-50">
          <div className="bg-blue-600 text-white px-4 py-2 rounded shadow">{joinToast}</div>
        </div>
      )}
      <h2 className="text-xl font-bold mb-4">Admin Control Room</h2>
      <div className="mb-4">
        <label className="block font-medium mb-1">Competition ID</label>
        <div className="flex gap-2">
          <input
            type="text"
            value={competitionId}
            onChange={e => setCompetitionId(e.target.value)}
            className="form-control w-full"
            placeholder="Enter Competition ID"
          />
          <div className="flex gap-2">
            <button
              className="btn btn-success"
              type="button"
              onClick={handleSaveId}
            >
              Save
            </button>
            <button className="btn btn-outline-secondary" type="button" onClick={handleAdminLogout}>Logout</button>
          </div>
        </div>
        {savedId && (
          <div className="text-green-700 mt-1 text-sm">Saved ID: <span className="font-mono">{savedId}</span></div>
        )}
        {savedId && (
          <div className="text-sm text-gray-700 mt-1">Competition submissions: <span className="font-medium">{competitionCount}</span></div>
        )}
      </div>
      <div className="flex items-center mb-4">
        <span className={`px-3 py-1 rounded text-white font-semibold mr-4 ${status === 'Live' ? 'bg-green-600' : 'bg-yellow-500'}`}>
          {status}
        </span>
      </div>
      {savedId && (
        <div className="mt-6">
          <h3 className="text-lg font-semibold mb-2">Joined Teams</h3>
          {(!teams || teams.length === 0) ? (
            <div className="text-sm text-muted">No teams joined yet</div>
          ) : (
            <div className="overflow-x-auto border rounded">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr>
                    <th className="border px-2 py-1">Team ID</th>
                    <th className="border px-2 py-1">Team Name</th>
                  </tr>
                </thead>
                <tbody>
                  {teams.map(team => (
                    <tr key={team.id || team.team_id || team.name}>
                      <td className="border px-2 py-1">{team.id || team.team_id || ''}</td>
                      <td className="border px-2 py-1 font-medium text-gray-800">{team.name || team.team_name || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      <div className="mt-6">
        <h3 className="text-lg font-semibold mb-2">Category / Questions</h3>
        <div className="mb-3">
          <label className="block font-medium mb-1">Category</label>
          <select className="w-full border rounded px-3 py-2" value={selectedCategory} onChange={e => setSelectedCategory(e.target.value)}>
            <option value="">-- select category --</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.title || c.id}</option>)}
          </select>
        </div>

        <div className="mb-3">
          <label className="block font-medium mb-1">Questions</label>
          <div className="max-h-40 overflow-auto border rounded">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr>
                  <th className="border px-2 py-1">Select</th>
                  <th className="border px-2 py-1">Question</th>
                </tr>
              </thead>
              <tbody>
                {questions.length === 0 && (
                  <tr>
                    <td colSpan="2" className="p-2 text-sm text-muted">No questions for this category</td>
                  </tr>
                )}
                {questions.map(q => (
                  <tr key={q.id} className="align-top">
                    <td className="border px-2 py-1">
                      <input
                        type="radio"
                        name="selectedQuestion"
                        value={q.id}
                        checked={String(selectedQuestionId) === String(q.id)}
                        onChange={() => setSelectedQuestionId(q.id)}
                      />
                    </td>
                    <td className="border px-2 py-1">{q.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {selectedQuestion && (
          <div className="mb-3">
            <h4 className="font-semibold">Preview</h4>
            <div className="mt-3 mb-3">
              <div className="mb-2">
                <label className="block font-medium mb-1">Timer (seconds)</label>
                <input type="number" min="1" value={timerSeconds} onChange={e => setTimerSeconds(e.target.value)} className="form-control w-32" />
              </div>
              <div className="flex gap-2">
                <button className="btn btn-primary" onClick={handlePostNext}>Post Selected Question</button>
                <button className="btn btn-warning" onClick={handleClearQuestion}>Clear Question Submissions</button>
                <button className="btn btn-danger" onClick={handleRestartCompetition}>Restart Competition (clear all)</button>
              </div>
            </div>
            <div className="mb-2">{selectedQuestion.text}</div>
            <div className="text-sm text-gray-700 mb-2">Submissions for this question: <span className="font-medium">{questionCount}</span></div>
            {selectedQuestion.image_url && <img src={selectedQuestion.image_url} alt="question" className="max-w-xs mb-2" />}
            <ul className="list-decimal pl-6">
              {options.map((o,i) => <li key={o.id || i}>{o.text || o.label}</li>)}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
