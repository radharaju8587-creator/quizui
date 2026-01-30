import React, { useState, useEffect } from 'react';
import api from '../api';
import ExcelBulkUpload from './ExcelBulkUpload';
import QuestionManager from './QuestionManager';
import AdminControlRoom from './AdminControlRoom';
import CategoryManager from './CategoryManager';

// Custom hook to generate a random unique ID
function useCompetitionId() {
  const [id, setId] = useState('');

  const generateId = () => {
    const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
    setId(`ZDAR-${randomStr}`);
  };

  return [id, generateId];
}

export default function CompetitionCreator() {
  const [competitionId, generateCompetitionId] = useCompetitionId();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('control');
  

  return (
    <div className="container py-5">
      <h2 className="mb-4">Admin Panel</h2>
      <ul className="nav nav-tabs mb-4" role="tablist">
        <li className="nav-item" role="presentation">
          <button className={`nav-link${activeTab === 'control' ? ' active' : ''}`} onClick={() => setActiveTab('control')} type="button" role="tab">Control Room & Timer</button>
        </li>
        <li className="nav-item" role="presentation">
          <button className={`nav-link${activeTab === 'questions' ? ' active' : ''}`} onClick={() => setActiveTab('questions')} type="button" role="tab">Question Manager</button>
        </li>
        <li className="nav-item" role="presentation">
          <button className={`nav-link${activeTab === 'bulk' ? ' active' : ''}`} onClick={() => setActiveTab('bulk')} type="button" role="tab">Bulk Upload</button>
        </li>
        <li className="nav-item" role="presentation">
          <button className={`nav-link${activeTab === 'id' ? ' active' : ''}`} onClick={() => setActiveTab('id')} type="button" role="tab">Competition ID</button>
        </li>
        <li className="nav-item" role="presentation">
          <button className={`nav-link${activeTab === 'categories' ? ' active' : ''}`} onClick={() => setActiveTab('categories')} type="button" role="tab">Categories</button>
        </li>
      </ul>
      <div className="tab-content bg-white p-4 rounded shadow">
        {activeTab === 'control' && (
          <>
            <AdminControlRoom />
          </>
        )}
        {activeTab === 'questions' && (
          <QuestionManager />
        )}
        {activeTab === 'bulk' && (
          <ExcelBulkUpload />
        )}
        {activeTab === 'categories' && (
          <CategoryManager />
        )}
        {activeTab === 'id' && (
          <div className="text-center">
            <button
              className="btn btn-primary mb-4"
              onClick={generateCompetitionId}
            >
              Generate Competition ID
            </button>
            {competitionId && (
              <div>
                <div className="text-3xl font-mono text-success border border-success rounded p-4 d-inline-block mb-3">
                  {competitionId}
                </div>
                <div className="mb-3">
                  <input className="w-full border rounded px-3 py-2 mb-2" placeholder="Title" value={title} onChange={e => setTitle(e.target.value)} />
                  <input className="w-full border rounded px-3 py-2" placeholder="Description" value={description} onChange={e => setDescription(e.target.value)} />
                </div>
                <button
                  className="btn btn-success"
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await api.createCompetition({ id: competitionId, title, description });
                      alert('Competition saved');
                    } catch (err) {
                      console.error(err);
                      alert('Save failed: ' + err.message);
                    } finally {
                      setSaving(false);
                    }
                  }}
                  disabled={saving}
                >
                  {saving ? 'Saving...' : 'Save Competition'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
