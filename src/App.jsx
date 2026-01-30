import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import CompetitionCreator from './admin/CompetitionCreator';
import ParticipantJoin from './participant/ParticipantJoin';
import GameRoomAnswerGrid from './participant/GameRoomAnswerGrid';
import Score from './participant/Score';
export default function App() {
  const [bgColor, setBgColor] = useState(() => localStorage.getItem('appBgColor') || '#eaf2ff');

  useEffect(() => {
    try {
      localStorage.setItem('appBgColor', bgColor);
      document.documentElement.style.setProperty('--app-bg-color', bgColor);
    } catch (e) { /* ignore */ }
  }, [bgColor]);

  return (
    <div className="min-h-screen w-full" style={{ background: bgColor }}>
      <div className="w-full max-w-4xl mx-auto pt-8">
        <div className="flex justify-end items-center mb-4 gap-3">
          <label className="text-sm mr-2">Background</label>
          <input type="color" value={bgColor} onChange={e => setBgColor(e.target.value)} title="Pick background color" />
        </div>
        <Router>
          <Routes>
            <Route path="/admin" element={<CompetitionCreator />} />
            <Route path="/participant" element={<ParticipantJoin />} />
            <Route path="/game" element={<GameRoomAnswerGrid />} />
            <Route path="/score" element={<Score />} />
            <Route path="/" element={<Navigate to="/admin" />} />
          </Routes>
        </Router>
      </div>
    </div>
  );
}
