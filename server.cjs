const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

// DB pool for persisting socket-submitted answers
const { Pool } = require('pg');
const dbPool = new Pool({
  user: process.env.PGUSER || 'GamesvcUser',
  password: process.env.PGPASSWORD || 'GamePwd',
  host: process.env.PGHOST || 'localhost',
  port: process.env.PGPORT ? parseInt(process.env.PGPORT, 10) : 5432,
  database: process.env.PGDATABASE || 'quizui',
  max: 5,
});

// In-memory timers per competition: { [competitionId]: { start: number(ms), end: number(ms), seconds: number } }
const timers = {};
// store the last posted question per competition so joining clients can receive it
const currentQuestions = {};
// track clears so submissions prior to a clear are considered stale
const cleared = { questions: {}, competitions: {} };

io.on('connection', (socket) => {
  console.log('client connected', socket.id);

  socket.on('join', (roomOrPayload) => {
    try {
      // support both string room id and an object payload with participant info
      let competitionRoom = roomOrPayload;
      let participantInfo = null;
      if (roomOrPayload && typeof roomOrPayload === 'object') {
        competitionRoom = roomOrPayload.competitionId || roomOrPayload.competition_id || roomOrPayload.room;
        participantInfo = { participantId: roomOrPayload.participantId || roomOrPayload.participant_id, displayName: roomOrPayload.displayName || roomOrPayload.display_name, teamId: roomOrPayload.teamId || roomOrPayload.team_id };
      }
      console.log(`socket ${socket.id} joining room ${competitionRoom}`, participantInfo ? { participantInfo } : '');
      if (competitionRoom) socket.join(competitionRoom);
      // if participant info provided, notify the room (admins)
      if (participantInfo && competitionRoom) {
        try { io.to(competitionRoom).emit('participantJoined', participantInfo); } catch (e) { console.error('emit participantJoined failed', e); }
      }

      // If a timer is active for this room, send its state to the joining socket so client can sync
      const t = timers[competitionRoom];
      if (t && t.end && t.end > Date.now()) {
        socket.emit('startTimer', { end: t.end, start: t.start, seconds: t.seconds });
      }
      // If there's a currently posted question for this room, send it so the joining client sees it
      const current = currentQuestions[competitionRoom];
      if (current) socket.emit('newQuestion', { question: current });
    } catch (err) {
      console.error('Error handling join event', err);
    }
  });

  socket.on('postQuestion', (payload) => {
    const { competitionId, question } = payload;
    if (!competitionId) return;
    console.log(`Posting question to room ${competitionId}`);
    // persist the latest question for this competition and broadcast it
    try {
      currentQuestions[competitionId] = question;
    } catch (err) {
      console.error('Failed to save current question', err);
    }
    io.to(competitionId).emit('newQuestion', { question });
    try {
      const room = io.sockets.adapter.rooms.get(String(competitionId));
      const members = room ? Array.from(room) : [];
      console.log(`Room ${competitionId} members:`, members);
    } catch (e) { console.error('failed to list room members', e); }
  });

  // start a countdown timer for a competition (seconds)
  socket.on('startTimer', (payload) => {
    try {
      const { competitionId, seconds } = payload || {};
      if (!competitionId || !seconds) return;
      const start = Date.now();
      const end = start + (Number(seconds) * 1000);
      timers[competitionId] = { start, end, seconds: Number(seconds) };
      io.to(competitionId).emit('startTimer', { end, start, seconds: Number(seconds) });
      console.log(`Started timer for ${competitionId} ends at ${new Date(end).toISOString()}`);
    } catch (err) {
      console.error('startTimer error', err);
    }
  });

  socket.on('submitAnswer', (data) => {
    // Persist submitted answers to DB (validate then upsert by participant+question)
    (async () => {
      try {
        const { participantId, questionId, optionId, remainingSeconds, competitionId, answerIndex } = data || {};
        console.log('Answer submitted', { participantId, questionId, optionId, remainingSeconds, competitionId, answerIndex });
        if (!participantId || !questionId) {
          socket.emit('submissionSaved', { ok: false, error: 'missing participantId or questionId' });
          return;
        }

        // Validate participant exists and (optionally) belongs to the provided competition
        const pRes = await dbPool.query('SELECT id, competition_id FROM participants WHERE id = $1 LIMIT 1', [Number(participantId)]);
        if (pRes.rowCount === 0) {
          socket.emit('submissionSaved', { ok: false, error: 'participant not found' });
          return;
        }
        const participantRow = pRes.rows[0];
        if (competitionId && String(participantRow.competition_id) !== String(competitionId)) {
          socket.emit('submissionSaved', { ok: false, error: 'participant does not belong to the specified competition' });
          return;
        }

        // If optionId provided, validate it exists and belongs to the question
        if (optionId) {
          const oRes = await dbPool.query('SELECT id, question_id FROM options WHERE id = $1 LIMIT 1', [Number(optionId)]);
          if (oRes.rowCount === 0) {
            socket.emit('submissionSaved', { ok: false, error: 'option not found' });
            return;
          }
          const optRow = oRes.rows[0];
          if (String(optRow.question_id) !== String(questionId)) {
            socket.emit('submissionSaved', { ok: false, error: 'option does not belong to the specified question' });
            return;
          }
        }

        // Prevent duplicate submission: participant can submit only once per question
        const exists = await dbPool.query('SELECT id, submitted_at FROM submissions WHERE participant_id = $1 AND question_id = $2 LIMIT 1', [Number(participantId), Number(questionId)]);
        if (exists.rowCount > 0) {
          const row = exists.rows[0];
          const submittedAt = row.submitted_at ? new Date(row.submitted_at).getTime() : 0;
          const clearQ = cleared.questions[questionId] || 0;
          const clearC = competitionId ? (cleared.competitions[competitionId] || 0) : 0;
          const mostRecentClear = Math.max(clearQ, clearC);
          if (submittedAt < mostRecentClear) {
            // stale submission (before a clear) — remove and allow new insert
            try { await dbPool.query('DELETE FROM submissions WHERE id = $1', [row.id]); } catch (e) { console.error('failed deleting stale submission', e); }
          } else {
            socket.emit('submissionSaved', { ok: false, error: 'participant has already submitted for this question' });
            return;
          }
        }

        // Insert new submission
        const sql = `INSERT INTO submissions (participant_id, question_id, option_id, remaining_seconds) VALUES ($1,$2,$3,$4) RETURNING *`;
        const vals = [Number(participantId), Number(questionId), optionId ? Number(optionId) : null, remainingSeconds !== undefined && remainingSeconds !== null ? Number(remainingSeconds) : null];
        const res = await dbPool.query(sql, vals);
        const saved = res && res.rows && res.rows[0] ? res.rows[0] : null;
        socket.emit('submissionSaved', { ok: true, submission: saved });
        // also notify room (admin) if competitionId provided
        if (competitionId) io.to(competitionId).emit('submission', { participantId, questionId, optionId, remainingSeconds, saved });
      } catch (err) {
        console.error('Error saving submission', err);
        try { socket.emit('submissionSaved', { ok: false, error: err.message }); } catch (e) { }
      }
    })();
  });

  socket.on('disconnect', () => {
    console.log('client disconnected', socket.id);
  });

  // Admin/room control: clear submissions for a question
  socket.on('clearSubmissionsForQuestion', (payload) => {
    try {
      const { questionId, competitionId } = payload || {};
      if (!questionId) return;
      cleared.questions[questionId] = Date.now();
      // If the current cached question for the competition matches, remove it
      if (competitionId) {
        const cur = currentQuestions[competitionId];
        if (cur && (String(cur.id) === String(questionId) || String(cur.question_id) === String(questionId))) {
          try { delete currentQuestions[competitionId]; } catch (e) { }
        }
      }
      io.to(competitionId || '').emit('submissionsCleared', { questionId, competitionId });
      console.log(`Clear submissions for question ${questionId} competition ${competitionId}`);
    } catch (err) {
      console.error('clearSubmissionsForQuestion error', err);
    }
  });

  // Admin/room control: clear all submissions for a competition
  socket.on('clearSubmissionsForCompetition', (payload) => {
    try {
      const { competitionId } = payload || {};
      if (!competitionId) return;
      try { delete currentQuestions[competitionId]; } catch (e) { }
      cleared.competitions[competitionId] = Date.now();
      io.to(competitionId).emit('submissionsCleared', { competitionId });
      console.log(`Clear submissions for competition ${competitionId}`);
    } catch (err) {
      console.error('clearSubmissionsForCompetition error', err);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Socket.IO server running on port ${PORT}`);
});
