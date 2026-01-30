import React, { useEffect, useState } from 'react';
import api from '../api';

export default function CategoryManager() {
  const [categories, setCategories] = useState([]);
  const [id, setId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const rows = await api.listCategories();
      setCategories(rows || []);
    } catch (err) {
      console.error('Failed to load categories', err);
      setCategories([]);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createCategory({ id, title, description });
      setId(''); setTitle(''); setDescription('');
      await load();
      alert('Category created');
    } catch (err) {
      console.error(err);
      alert('Create failed: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto p-6 bg-white rounded shadow-md">
      <h2 className="text-xl font-bold mb-4">Category Manager</h2>

      <form onSubmit={handleCreate} className="space-y-3 mb-6">
        <div>
          <label className="block font-medium mb-1">ID</label>
          <input value={id} onChange={e => setId(e.target.value)} className="w-full border rounded px-3 py-2" placeholder="e.g. general" required />
        </div>
        <div>
          <label className="block font-medium mb-1">Title</label>
          <input value={title} onChange={e => setTitle(e.target.value)} className="w-full border rounded px-3 py-2" required />
        </div>
        <div>
          <label className="block font-medium mb-1">Description</label>
          <input value={description} onChange={e => setDescription(e.target.value)} className="w-full border rounded px-3 py-2" />
        </div>
        <button className="btn btn-primary" disabled={saving} type="submit">{saving ? 'Saving...' : 'Create Category'}</button>
      </form>

      <h3 className="text-lg font-semibold mb-2">Existing Categories</h3>
      <div className="overflow-x-auto border rounded">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="border px-2 py-1">Title</th>
              <th className="border px-2 py-1">ID</th>
              <th className="border px-2 py-1">Description</th>
            </tr>
          </thead>
          <tbody>
            {(!categories || categories.length === 0) && (
              <tr>
                <td colSpan="3" className="p-2 text-sm text-muted">No categories yet</td>
              </tr>
            )}
            {categories.map((c) => (
              <tr key={c.id} className="align-top">
                <td className="border px-2 py-2 font-bold">{c.title}</td>
                <td className="border px-2 py-2"><span className="text-sm text-muted">{c.id}</span></td>
                <td className="border px-2 py-2">{c.description || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
