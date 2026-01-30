import React, { useState, useEffect } from 'react';
import api from '../api';

export default function QuestionManager() {
  const [questions, setQuestions] = useState([]);
  const [form, setForm] = useState({
    text: '',
    imageUrl: '',
    options: ['', '', '', ''],
    correct: 0,
  });
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('');

  useEffect(() => {
    let mounted = true;
    api.listCategories().then(rows => { if (mounted) setCategories(rows || []); }).catch(err => { console.error(err); if (mounted) setCategories([]); });
    return () => { mounted = false; };
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleOptionChange = (idx, value) => {
    setForm((prev) => {
      const options = [...prev.options];
      options[idx] = value;
      return { ...prev, options };
    });
  };

  const handleCorrectChange = (idx) => {
    setForm((prev) => ({ ...prev, correct: idx }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const newQ = { ...form };
    // send to API (best-effort) with selected category and options
    const payload = {
      category_id: selectedCategory || 'default',
      text: newQ.text,
      image_url: newQ.imageUrl,
      position: 0,
      options: newQ.options.map((t, i) => ({ label: String.fromCharCode(65 + i), text: t, is_correct: newQ.correct === i }))
    };
    console.log('Creating question with payload:', payload);
    api.createQuestion(payload).then((created) => {
      // merge returned options if any
      const merged = Object.assign({}, newQ, { id: created && created.id });
      setQuestions((prev) => [...prev, merged]);
      setForm({ text: '', imageUrl: '', options: ['', '', '', ''], correct: 0 });
      setSelectedCategory('');
    }).catch(err => {
      console.error('Failed to create question', err);
      alert('Failed to save question: ' + err.message);
    });
  };

  return (
    <div className="max-w-xl mx-auto p-6 bg-white rounded shadow-md">
      <h2 className="text-xl font-bold mb-4">Question Manager</h2>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block font-medium mb-1">Category</label>
          <select value={selectedCategory} onChange={e => setSelectedCategory(e.target.value)} className="w-full border rounded px-3 py-2 mb-2">
            <option value="">Select category</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.title || c.id}</option>)}
          </select>
        </div>
        <div>
          <label className="block font-medium mb-1">Question Text</label>
          <input
            type="text"
            name="text"
            value={form.text}
            onChange={handleChange}
            className="w-full border rounded px-3 py-2"
            required
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Image URL</label>
          <input
            type="text"
            name="imageUrl"
            value={form.imageUrl}
            onChange={handleChange}
            className="w-full border rounded px-3 py-2"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Options</label>
          {form.options.map((opt, idx) => (
            <div key={idx} className="flex items-center mb-2">
              <input
                type="text"
                value={opt}
                onChange={(e) => handleOptionChange(idx, e.target.value)}
                className="border rounded px-2 py-1 mr-2 flex-1"
                required
              />
              <input
                type="radio"
                name="correct"
                checked={form.correct === idx}
                onChange={() => handleCorrectChange(idx)}
                className="mr-2"
              />
              <span>Correct</span>
            </div>
          ))}
        </div>
        <button
          type="submit"
          className="btn btn-primary"
        >
          Add Question
        </button>
      </form>
      <div className="mt-8">
        <h3 className="text-lg font-semibold mb-2">Preview Questions</h3>
        <div className="overflow-x-auto border rounded">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr>
                <th className="border px-2 py-1">Question</th>
                <th className="border px-2 py-1">Image</th>
                <th className="border px-2 py-1">Options</th>
              </tr>
            </thead>
            <tbody>
              {questions.map((q, i) => (
                <tr key={q.id || i} className="align-top">
                  <td className="border px-2 py-2 align-top">{q.text}</td>
                  <td className="border px-2 py-2 align-top">
                    {(q.imageUrl || q.image_url) ? (
                      <img src={q.imageUrl || q.image_url} alt="Question" className="max-w-xs" />
                    ) : (
                      <span className="text-sm text-gray-500">-</span>
                    )}
                  </td>
                  <td className="border px-2 py-2 align-top">
                    <ul className="list-disc pl-5">
                      {(q.options || []).map((opt, idx) => {
                        const text = (opt && (opt.text || opt.label)) || String(opt || '');
                        const isCorrect = (typeof q.correct === 'number' && q.correct === idx) || (opt && opt.is_correct);
                        return (
                          <li key={idx} className={isCorrect ? 'font-bold text-green-700' : ''}>
                            {text} {isCorrect && <span>(Correct)</span>}
                          </li>
                        );
                      })}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
