import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import socket from '../socket';
import api from '../api';

export default function Score() {
  const navigate = useNavigate();
  const [message, setMessage] = useState('Waiting for questions...');
  const [competitionId, setCompetitionId] = useState(localStorage.getItem('competitionId') || '');
  const [loading, setLoading] = useState(false);
  const [teams, setTeams] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [error, setError] = useState(null);
  const [polling, setPolling] = useState(false);
  const intervalRef = useRef(null);

  useEffect(() => {
    const onNewQuestion = (payload) => {
      try {
        // When admin posts a question, navigate to the game view
        navigate('/game');
      } catch (e) { console.error(e); }
    };
    socket.on('newQuestion', onNewQuestion);
    return () => { socket.off('newQuestion', onNewQuestion); };
  }, [navigate]);

  const fetchScores = async () => {
    setError(null);
    if (!competitionId) { setError('Enter a competition id'); return; }
    setLoading(true);
    try {
      const data = await api.getCompetitionScores(competitionId);
      setTeams(data.teams || []);
      setParticipants(data.participants || []);
      setMessage(`Scores for ${competitionId}`);
    } catch (err) {
      console.error('Failed to fetch scores', err);
      setError(err.message || 'Failed to fetch');
    } finally { setLoading(false); }
  };

  const startPolling = () => {
    if (polling) return;
    // initial fetch then poll every 5s
    fetchScores();
    intervalRef.current = setInterval(() => { fetchScores(); }, 5000);
    setPolling(true);
  };

  const stopPolling = () => {
    try { if (intervalRef.current) clearInterval(intervalRef.current); } catch (e) { /* ignore */ }
    intervalRef.current = null;
    setPolling(false);
  };

  useEffect(() => {
    return () => { stopPolling(); };
  }, []);

  return (
    <div className="max-w-md mx-auto p-6 bg-white rounded shadow-md text-center">
      <h2 className="text-xl font-bold mb-4">Scorecard</h2>
      <div className="text-lg mb-4">{message}</div>
      <div className="mb-4">
        <label className="block font-medium mb-1">Competition ID</label>
        <div className="flex gap-2">
          <input className="flex-1 border rounded px-3 py-2" value={competitionId} onChange={e => setCompetitionId(e.target.value)} />
          {!polling ? (
            <button className="btn btn-primary" onClick={startPolling} disabled={loading}>{loading ? 'Loading...' : 'Start Updating'}</button>
          ) : (
            <button className="btn btn-secondary" onClick={stopPolling}>Stop Updating</button>
          )}
        </div>
        {error && <div className="text-red-600 mt-2">{error}</div>}
      </div>

      {teams && teams.length > 0 && (
        <div className="mb-4 w-full">
          <h3 className="font-semibold mb-2">Team Scores</h3>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr>
                <th className="border px-2 py-1">Team</th>
                <th className="border px-2 py-1">Sum</th>
                <th className="border px-2 py-1">Avg</th>
                <th className="border px-2 py-1">Max</th>
                <th className="border px-2 py-1">Answered</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                // try to compute team aggregates from participants per-question scores
                const getQMap = (p) => {
                  if (!p) return null;
                  // scores as array [{question_id, score}]
                  if (Array.isArray(p.scores) && p.scores.length) {
                    const m = {};
                    p.scores.forEach(s => { const q = s.question_id || s.questionId || s.qid || s.question || s.id; const sc = s.score || s.points || s.value; if (q !== undefined) m[q] = Number(sc) || 0; });
                    return Object.keys(m).length ? m : null;
                  }
                  if (p.scores && typeof p.scores === 'object' && !Array.isArray(p.scores)) return p.scores;
                  if (Array.isArray(p.answers) && p.answers.length) {
                    const m = {};
                    p.answers.forEach(a => { const q = a.question_id || a.questionId || a.qid || a.question; const sc = a.score || a.points || a.value; if (q !== undefined) m[q] = Number(sc) || 0; });
                    return Object.keys(m).length ? m : null;
                  }
                  return null;
                };

                // build map of teamName -> participants
                const teamsByName = {};
                participants.forEach(p => {
                  const name = p.team_name || p.team || p.teamName || '(no team)';
                  teamsByName[name] = teamsByName[name] || [];
                  teamsByName[name].push(p);
                });

                // collect all question ids seen
                const allQ = new Set();
                participants.forEach(p => { const qm = getQMap(p); if (qm) Object.keys(qm).forEach(q => allQ.add(q)); });

                // if no per-question data, fall back to provided teams
                if (allQ.size === 0) {
                  return teams.map(t => (
                    <tr key={t.team_id || t.team_name}>
                      <td className="border px-2 py-1">{t.team_name || '(no team)'}</td>
                      <td className="border px-2 py-1">{t.sum_score}</td>
                      <td className="border px-2 py-1">{t.avg_score}</td>
                      <td className="border px-2 py-1">{t.max_score}</td>
                      <td className="border px-2 py-1">{t.answered_count || 0}</td>
                    </tr>
                  ));
                }

                // compute derived team rows
                return Object.keys(teamsByName).map(name => {
                  const parts = teamsByName[name];
                  // per-question arrays
                  const perQ = {};
                  allQ.forEach(q => { perQ[q] = []; });
                  parts.forEach(p => {
                    const qm = getQMap(p);
                    allQ.forEach(q => {
                      if (qm && (q in qm)) perQ[q].push(Number(qm[q]) || 0);
                    });
                  });

                  let sum = 0;
                  let avgSum = 0;
                  Object.keys(perQ).forEach(q => {
                    const arr = perQ[q];
                    if (!arr || arr.length === 0) return; // no answers for this question in team
                    const mx = Math.max(...arr);
                    const avg = arr.reduce((a,b)=>a+b,0)/arr.length;
                    sum += mx;
                    avgSum += avg;
                  });

                  const maxScore = parts.reduce((m,p)=>Math.max(m, Number(p.total_score)||0), 0);
                  const answered = parts.reduce((s,p)=>s + (Number(p.answered_count)||0), 0);

                  return (
                    <tr key={name}>
                      <td className="border px-2 py-1">{name}</td>
                      <td className="border px-2 py-1">{sum}</td>
                      <td className="border px-2 py-1">{avgSum}</td>
                      <td className="border px-2 py-1">{maxScore}</td>
                      <td className="border px-2 py-1">{answered}</td>
                    </tr>
                  );
                });
              })()}
            </tbody>
          </table>
        </div>
      )}

      {participants && participants.length > 0 && (
        <div className="mb-4 w-full">
          <h3 className="font-semibold mb-2">Individual Scores</h3>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr>
                <th className="border px-2 py-1">Participant</th>
                <th className="border px-2 py-1">Team</th>
                <th className="border px-2 py-1">Score</th>
                <th className="border px-2 py-1">Average</th>
                <th className="border px-2 py-1">Answered</th>
              </tr>
            </thead>
            <tbody>
              {participants.map(p => {
                // determine per-question scores if available
                let qm = null;
                if (Array.isArray(p.scores) && p.scores.length) {
                  qm = {};
                  p.scores.forEach(s => { const q = s.question_id || s.questionId || s.qid || s.question || s.id; const sc = s.score || s.points || s.value; if (q !== undefined) qm[q] = Number(sc) || 0; });
                } else if (p.scores && typeof p.scores === 'object' && !Array.isArray(p.scores)) qm = p.scores;
                else if (Array.isArray(p.answers) && p.answers.length) {
                  qm = {};
                  p.answers.forEach(a => { const q = a.question_id || a.questionId || a.qid || a.question; const sc = a.score || a.points || a.value; if (q !== undefined) qm[q] = Number(sc) || 0; });
                }

                let avg = 0;
                if (qm) {
                  const vals = Object.values(qm).map(v => Number(v) || 0);
                  avg = vals.length ? (vals.reduce((a,b) => a + b, 0) / vals.length) : 0;
                } else if (p.answered_count && Number(p.answered_count) > 0) {
                  avg = (Number(p.total_score) || 0) / Number(p.answered_count);
                }

                return (
                  <tr key={p.participant_id}>
                    <td className="border px-2 py-1">{p.display_name}</td>
                    <td className="border px-2 py-1">{p.team_name || ''}</td>
                    <td className="border px-2 py-1">{p.total_score}</td>
                    <td className="border px-2 py-1">{avg}</td>
                    <td className="border px-2 py-1">{p.answered_count || 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
