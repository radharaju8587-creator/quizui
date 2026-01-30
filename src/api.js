const BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';

async function request(path, opts = {}) {
  const url = `${BASE}${path}`;
  const res = await fetch(url, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opts));
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status} ${res.statusText} - ${text}`);
  }
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) return res.json();
  return null;
}

export async function listCompetitions() {
  return request('/api/competitions');
}

export async function createCompetition(payload) {
  return request('/api/competitions', { method: 'POST', body: JSON.stringify(payload) });
}

export async function listQuestions() {
  return request('/api/questions');
}

export async function listTeams(competitionId) {
  if (competitionId) return request(`/api/teams?competition_id=${encodeURIComponent(competitionId)}`);
  return request('/api/teams');
}

export async function createTeam(payload) {
  return request('/api/teams', { method: 'POST', body: JSON.stringify(payload) });
}

export async function listParticipants(filters = {}) {
  const qs = Object.entries(filters).map(([k,v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return request(`/api/participants${qs ? ('?' + qs) : ''}`);
}

export async function createParticipant(payload) {
  return request('/api/participants', { method: 'POST', body: JSON.stringify(payload) });
}

export async function getCompetition(id) {
  if (!id) return null;
  const rows = await request(`/api/competitions?id=${encodeURIComponent(id)}`);
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

export async function createQuestion(payload) {
  return request('/api/questions', { method: 'POST', body: JSON.stringify(payload) });
}

export async function listQuestionsByCategory(categoryId) {
  return request(`/api/questions?category_id=${encodeURIComponent(categoryId)}`);
}

export async function listOptionsByQuestion(questionId) {
  return request(`/api/options?question_id=${encodeURIComponent(questionId)}`);
}

export async function createSubmission(payload) {
  return request('/api/submissions', { method: 'POST', body: JSON.stringify(payload) });
}

export async function clearSubmissionsByQuestion(questionId) {
  return request('/api/submissions/clearQuestion', { method: 'POST', body: JSON.stringify({ question_id: questionId }) });
}

export async function clearSubmissionsByCompetition(competitionId) {
  return request('/api/submissions/clearCompetition', { method: 'POST', body: JSON.stringify({ competition_id: competitionId }) });
}

export async function getSubmissionCountByQuestion(questionId) {
  return request(`/api/submissions/countByQuestion?question_id=${encodeURIComponent(questionId)}`);
}

export async function getSubmissionCountByCompetition(competitionId) {
  return request(`/api/submissions/countByCompetition?competition_id=${encodeURIComponent(competitionId)}`);
}

export async function getCompetitionScores(competitionId) {
  return request(`/api/scores/competition?competition_id=${encodeURIComponent(competitionId)}`);
}

export async function listCategories() {
  return request('/api/categories');
}

export async function createCategory(payload) {
  return request('/api/categories', { method: 'POST', body: JSON.stringify(payload) });
}

export default { listCompetitions, createCompetition, listQuestions, createQuestion, listQuestionsByCategory, listOptionsByQuestion, listCategories, createCategory, listTeams, createTeam, listParticipants, createParticipant, getCompetition, createSubmission, clearSubmissionsByQuestion, clearSubmissionsByCompetition, getSubmissionCountByQuestion, getSubmissionCountByCompetition, getCompetitionScores };
