import React from 'react';
import { useTimer } from '../hooks/useTimer';

export default function TimerDemo() {
  const { timeLeft, percent } = useTimer(100, () => alert('Time is up!'));

  return (
    <div className="max-w-md mx-auto p-4 bg-white rounded shadow">
      <div className="text-lg font-bold mb-2">Time Left: {timeLeft}s</div>
      <div className="w-full bg-gray-200 rounded h-4 mb-2">
        <div
          className="bg-blue-600 h-4 rounded"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="text-sm text-gray-700">{percent}% elapsed</div>
    </div>
  );
}
