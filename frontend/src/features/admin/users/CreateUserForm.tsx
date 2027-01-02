/** Neues Konto mit Rolle und Startpasswort. */

import { useState, type FormEvent } from 'react';

import { Button, Select, TextField } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/roleLabels';
import type { UserRole } from '@/lib/types';

import { MIN_PASSWORD_LENGTH } from './useUserActions';

const ROLES: UserRole[] = ['recorder', 'reader', 'admin'];

interface CreateUserFormProps {
  onCreated: () => void;
  onCancel: () => void;
}

export function CreateUserForm({ onCreated, onCancel }: CreateUserFormProps) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('recorder');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/users', {
        username,
        email: email || null,
        role,
        initial_password: password,
      });
      onCreated();
    } catch (err) {
      if (err instanceof ApiError) setError(err.problem.detail ?? err.problem.title);
      else setError('Anlegen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
      <TextField
        label="Benutzername"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        required
      />
      <TextField
        label="E-Mail (optional)"
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Select label="Rolle" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABELS[r]}
          </option>
        ))}
      </Select>
      <TextField
        label="Initial-Passwort"
        hint={`mindestens ${MIN_PASSWORD_LENGTH} Zeichen, muss beim ersten Anmelden geändert werden`}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        minLength={MIN_PASSWORD_LENGTH}
        required
        error={error}
      />
      <div className="flex gap-2">
        <Button type="submit" variant="filled" fullWidth disabled={busy}>
          {busy ? 'Speichere…' : 'Anlegen'}
        </Button>
        <Button type="button" variant="bordered" onClick={onCancel}>
          Abbrechen
        </Button>
      </div>
    </form>
  );
}
