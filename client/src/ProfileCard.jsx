import { useState } from 'react';

const list = (text) => text.split(',').map((item) => item.trim()).filter(Boolean);

/** What was read from the resume. The newest one in a chat can be corrected. */
export function ProfileCard({ profile, editable, disabled, onSave, onDelete }) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <form
        className="profile edit"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setEditing(false);
          onSave({
            roles: list(form.get('roles')),
            years: Number(form.get('years')),
            city: form.get('city'),
            skills: list(form.get('skills')),
            abroad: form.has('abroad'),
          });
        }}
      >
        <label>Roles, up to 3<input name="roles" required defaultValue={profile.roles.join(', ')} /></label>
        <div className="pair">
          <label>Years of work<input name="years" type="number" min="0" max="50" step="0.5" required defaultValue={profile.years} /></label>
          <label>City<input name="city" defaultValue={profile.city} /></label>
        </div>
        <label>Skills<textarea name="skills" required rows={3} defaultValue={profile.skills.join(', ')} /></label>
        <label className="check"><input name="abroad" type="checkbox" defaultChecked={profile.abroad} /> Include jobs outside {profile.country}</label>
        <div className="actions">
          <button type="submit" className="primary" disabled={disabled}>Save and match again</button>
          <button type="button" onClick={() => setEditing(false)}>Cancel</button>
        </div>
      </form>
    );
  }

  return (
    <div className="profile">
      <dl>
        <dt>Roles</dt><dd>{profile.roles.join(', ')}</dd>
        <dt>Experience</dt><dd>{profile.years === 0 ? 'Fresher' : `${profile.years} ${profile.years === 1 ? 'year' : 'years'}`}</dd>
        <dt>City</dt><dd>{profile.city || 'Not stated'}{profile.abroad && ', open to jobs abroad'}</dd>
        <dt>Skills</dt><dd>{profile.skills.join(', ')}</dd>
      </dl>
      {editable && (
        <div className="actions">
          <button type="button" className="primary" onClick={() => setEditing(true)} disabled={disabled}>Correct this</button>
          <button type="button" onClick={onDelete} disabled={disabled}>Delete my profile</button>
        </div>
      )}
    </div>
  );
}
