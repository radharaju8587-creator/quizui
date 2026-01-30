import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';

export default function ParticipantJoin() {
  const [competitionId, setCompetitionId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [createNewTeam, setCreateNewTeam] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState('');
  const [newTeamName, setNewTeamName] = useState('');
  const [teams, setTeams] = useState([]);
  const [validated, setValidated] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    (async () => {
      try {
        // determine team (create if needed)
        let teamId = null;
        let teamName = null;
        if (createNewTeam) {
          const created = await api.createTeam({ competition_id: competitionId, name: newTeamName });
          teamId = created && created.id;
          teamName = created && created.name ? created.name : newTeamName;
        } else {
          // selectedTeam may be an id or a name depending on how the select value was set.
        const t = teams.find(x => String(x.id) === String(selectedTeam) || x.name === selectedTeam);
          if (!t) { alert('Please select a valid team'); return; }
          teamId = t.id;
          teamName = t.name;
        }

        // check for existing participant with same display name in this competition
        const existing = await api.listParticipants({ competition_id: competitionId, display_name: displayName });
        if (!existing || existing.length === 0) {
          // create participant
          const created = await api.createParticipant({ competition_id: competitionId, team_id: teamId, display_name: displayName });
          const pid = created && created.id;
          localStorage.setItem('competitionId', competitionId);
          localStorage.setItem('displayName', displayName);
          localStorage.setItem('teamName', teamName);
          if (teamId) localStorage.setItem('teamId', String(teamId));
          if (pid) localStorage.setItem('participantId', String(pid));
          navigate('/game');
        } else {
          const p = existing[0];
          if (String(p.team_id) === String(teamId)) {
            // same team — allow
            localStorage.setItem('competitionId', competitionId);
            localStorage.setItem('displayName', displayName);
            localStorage.setItem('teamName', teamName);
            if (teamId) localStorage.setItem('teamId', String(teamId));
            localStorage.setItem('participantId', String(p.id));
            navigate('/game');
          } else {
            alert('Display name already taken by a different team. Please select the correct team or choose a different display name.');
            return;
          }
        }
      } catch (err) {
        console.error(err);
        alert('Join failed: ' + err.message);
      }
    })();
  };

  // Manual validate: clear teams and hide fields when competitionId changes
  useEffect(() => {
    setTeams([]);
    setSelectedTeam('');
    setValidated(false);
  }, [competitionId]);

  const validateCompetition = async () => {
    if (!competitionId || !competitionId.trim()) {
      alert('Enter a Competition ID first');
      return;
    }
    try {
      const comp = await api.getCompetition(competitionId);
      if (!comp) {
        alert('Competition ID not found. Please enter a valid ID.');
        setValidated(false);
        return;
      }
      // exists — mark validated and load teams
      setValidated(true);
      const rows = await api.listTeams(competitionId);
      setTeams(rows || []);
      setSelectedTeam('');
    } catch (err) {
      console.error('Validation failed', err);
      alert('Failed to validate competition: ' + err.message);
      setValidated(false);
    }
  };

  const navigate = useNavigate();

  return (
    <div className="max-w-md mx-auto p-6 bg-white rounded shadow-md">
      <h2 className="text-xl font-bold mb-4">Join Competition</h2>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block font-medium mb-1">Unique Competition ID</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={competitionId}
              onChange={e => setCompetitionId(e.target.value)}
              className="flex-1 border rounded px-3 py-2"
              required
            />
            <button type="button" className="btn btn-secondary" onClick={validateCompetition}>Validate</button>
          </div>
        </div>
        {/* hide the rest until competition is validated */}
        {!validated && (
          <div className="text-sm text-muted mt-2">Enter competition ID and click Validate to continue.</div>
        )}
        {validated && (
          <>
            <div>
              <label className="block font-medium mb-1">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                className="w-full border rounded px-3 py-2"
                required
              />
            </div>
            <div className="flex items-center mb-2">
              <input
                type="checkbox"
                checked={createNewTeam}
                onChange={() => setCreateNewTeam(!createNewTeam)}
                className="mr-2"
              />
              <span className="font-medium">Create New Team</span>
            </div>
            {createNewTeam ? (
              <div>
                <label className="block font-medium mb-1">New Team Name</label>
                <input
                  type="text"
                  value={newTeamName}
                  onChange={e => setNewTeamName(e.target.value)}
                  className="w-full border rounded px-3 py-2"
                  required
                />
              </div>
            ) : (
              <div>
                <label className="block font-medium mb-1">Select Team</label>
                <select
                  value={selectedTeam}
                  onChange={e => setSelectedTeam(e.target.value)}
                  className="w-full border rounded px-3 py-2"
                  required
                >
                  <option value="" disabled>Select a team</option>
                  {teams.map(team => (
                    <option key={team.id} value={team.id}>{team.name}</option>
                  ))}
                </select>
              </div>
            )}
          </>
        )}
        <button
          type="submit"
          className="btn btn-primary w-100"
        >
          Join
        </button>
      </form>
    </div>
  );
}
