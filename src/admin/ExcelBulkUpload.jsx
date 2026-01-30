import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import api from '../api';

export default function ExcelBulkUpload() {
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState({ total: 0, success: 0, failed: 0 });
  const [errors, setErrors] = useState([]);

  const normalizeKey = (k) => String(k || '').trim().toLowerCase().replace(/\s+/g, '');
  const normalizeId = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, '_');

  const findField = (row, candidates) => {
    for (const c of candidates) {
      if (Object.prototype.hasOwnProperty.call(row, c)) return row[c];
    }
    return '';
  };

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    setStatus('Parsing file...');
    setErrors([]);
    setProgress({ total: 0, success: 0, failed: 0 });

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const raw = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

        if (!raw || raw.length === 0) {
          setStatus('No rows found in the uploaded file');
          return;
        }

        // normalize rows: lowercase keys without spaces
        const rows = raw.map(r => {
          const nr = {};
          Object.keys(r).forEach(k => { nr[normalizeKey(k)] = r[k]; });
          return nr;
        });

        setProgress(p => ({ ...p, total: rows.length }));
        setStatus('Uploading questions...');

        const newErrors = [];
        let success = 0;
        let failed = 0;

        // fetch existing categories to avoid creating duplicates
        let existingCats = [];
        try {
          existingCats = await api.listCategories().catch(() => []);
        } catch (e) { existingCats = []; }
        const existingIds = new Set((existingCats || []).map(c => String(c.id).trim().toLowerCase()));

        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];

          const rawCategory = findField(r, ['category', 'categoryid', 'category_id']) || 'default';
          const category = normalizeId(rawCategory || 'default');

          // create category if missing
          if (!existingIds.has(String(category).trim().toLowerCase())) {
            try {
              await api.createCategory({ id: category, title: rawCategory || category, description: '' });
              existingIds.add(String(category).trim().toLowerCase());
            } catch (err) {
              // record error and skip creating this question
              failed += 1;
              newErrors.push({ row: i + 1, error: 'Failed to create category: ' + (err.message || String(err)) });
              setProgress({ total: rows.length, success, failed });
              continue;
            }
          }
          const questionText = findField(r, ['question', 'questiontext', 'question_text', 'text']);
          const imageUrl = findField(r, ['image', 'imageurl', 'image_url', 'imageurl']);

          const optA = findField(r, ['optiona', 'option1', 'a', '1']);
          const optB = findField(r, ['optionb', 'option2', 'b', '2']);
          const optC = findField(r, ['optionc', 'option3', 'c', '3']);
          const optD = findField(r, ['optiond', 'option4', 'd', '4']);

          const options = [String(optA || ''), String(optB || ''), String(optC || ''), String(optD || '')];

          // determine correct index
          let correctIdx = -1;
          const rawCorrect = findField(r, ['correct', 'correctoption', 'correct_answer', 'correctoption']);
          if (rawCorrect !== undefined && rawCorrect !== null && String(rawCorrect).trim() !== '') {
            const val = String(rawCorrect).trim();
            const up = val.toUpperCase();
            if (['A','B','C','D'].includes(up)) correctIdx = ['A','B','C','D'].indexOf(up);
            else if (/^[1-4]$/.test(val)) correctIdx = Number(val) - 1;
            else {
              // try match against option text
              const match = options.findIndex(o => String(o).trim().toLowerCase() === val.toLowerCase());
              if (match >= 0) correctIdx = match;
            }
          }

          const payload = {
            category_id: category || 'default',
            text: questionText || '',
            image_url: imageUrl || '',
            position: 0,
            options: options.map((t, idx) => ({ label: String.fromCharCode(65 + idx), text: t, is_correct: idx === correctIdx })),
          };

          try {
            await api.createQuestion(payload);
            success += 1;
          } catch (err) {
            failed += 1;
            newErrors.push({ row: i + 1, error: err.message || String(err) });
          }
          setProgress({ total: rows.length, success, failed });
        }

        setErrors(newErrors);
        setStatus(`Upload complete: ${success} success, ${failed} failed`);
      } catch (err) {
        console.error(err);
        setStatus('Failed to parse or upload: ' + (err.message || String(err)));
      }
    };
    reader.readAsArrayBuffer(file);
  };

  return (
    <div className="p-4">
      <label className="px-4 py-2 bg-green-600 text-black rounded cursor-pointer hover:bg-green-700 inline-block">
        Excel Bulk Upload
        <input
          type="file"
          accept=".xlsx,.csv"
          className="hidden"
          onChange={handleFileUpload}
        />
      </label>
      <a href="/ExcelBulkSample.csv" download className="ml-4 inline-block px-3 py-2 bg-gray-200 text-gray-800 rounded hover:bg-gray-300">Download sample CSV</a>

      <div className="mt-3">
        {status && <div className="text-sm mb-2">{status}</div>}
        {progress.total > 0 && (
          <div className="text-sm">Processed: {progress.success + progress.failed}/{progress.total} — Success: {progress.success} Failed: {progress.failed}</div>
        )}
        {errors && errors.length > 0 && (
          <div className="mt-2 text-sm text-red-600">
            <div className="font-semibold">Errors:</div>
            <ul className="list-disc pl-5">
              {errors.map((e, idx) => <li key={idx}>Row {e.row}: {e.error}</li>)}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
