/* Keep a shared catalog and the individual changes still waiting to sync. */
window.TTMeetingCatalog = (() => {
  'use strict';
  const cacheKey = 'tt_meeting_catalog';
  const changePrefix = 'tt_meeting_change_';
  const legacyKey = 'tt_recurring_meetings';
  const migrationKey = 'tt_meeting_legacy_queued';
  const initialNames = ['社長定例', '本部長コアタイム', '事業部長定例', 'コーヒー会', '部内会議'];
  const key = name => name.normalize('NFKC').toLowerCase();
  const kind = template => template.kind === 'vocabulary' ? 'vocabulary' : 'meeting';
  const sameName = (a, b) => kind(a) === kind(b) && key(a.name) === key(b.name);
  const distinct = values => [...new Set(values)];
  const candidates = value => distinct((Array.isArray(value) ? value : String(value ?? '').split(/\r?\n/))
    .filter(item => typeof item === 'string').map(item => item.trim()).filter(Boolean));
  const defaults = () => initialNames.map((name, index) => ({ id: 'preset-' + index, name, rooms: [], attendees: [] }));
  const read = (storage, name) => {
    try { return JSON.parse(storage.getItem(name)); } catch { return null; }
  };

  function mergeTemplate(templates, incoming) {
    const match = templates.find(item => item.id === incoming.id || sameName(item, incoming));
    if (!match) { templates.push(incoming); return; }
    templates[templates.indexOf(match)] = {
      ...match,
      rooms: distinct([...match.rooms, ...incoming.rooms]),
      attendees: distinct([...match.attendees, ...incoming.attendees]),
      ...(match.keywords || incoming.keywords ? { keywords: distinct([...(match.keywords || []), ...(incoming.keywords || [])]) } : {}),
      ...(match.context || incoming.context ? { context: match.context || incoming.context } : {}),
    };
  }

  function applyChanges(base, changes) {
    const templates = [...(base || defaults())];
    for (const change of changes) {
      if (change.type === 'import') {
        for (const template of change.templates) mergeTemplate(templates, template);
        continue;
      }
      const item = templates.find(template => template.id === change.template.id) ||
        templates.find(template => sameName(template, change.template));
      if (change.type === 'candidate') {
        if (item) templates[templates.indexOf(item)] = { ...item, [change.field]: distinct([...item[change.field], change.value]) };
        continue;
      }
      if (!change.before || !item) { mergeTemplate(templates, change.template); continue; }
      const next = change.template, before = change.before;
      // Reapply the edit against the latest catalog, preserving other devices' independent edits.
      const editList = field => {
        const previous = before[field] || [], current = item[field] || [];
        return distinct([
          ...(next[field] || []).filter(value => !previous.includes(value) || current.includes(value)),
          ...current.filter(value => !previous.includes(value)),
        ]);
      };
      const nameChanged = before.name !== next.name;
      const nameTaken = templates.some(template => template.id !== item.id && sameName(template, next));
      templates[templates.indexOf(item)] = {
        ...item,
        name: nameChanged && !nameTaken ? next.name : item.name,
        rooms: editList('rooms'),
        attendees: editList('attendees'),
        ...(next.keywords || item.keywords ? { keywords: editList('keywords') } : {}),
        ...(next.context !== undefined && next.context !== (before.context || '') ? { context: next.context } : {}),
      };
    }
    return templates;
  }

  function create({ changed, storage = window.TTStorage, request = (...args) => (window.TTDrive?.localRequest||fetch)(...args),
                    makeId = () => crypto.randomUUID(),
                    online = () => navigator.onLine !== false && !window.SumiOffline?.localOnly } = {}) {
    const empty = { revision: 0, templates: null, applied: [] };
    let base = read(storage, cacheKey) || empty, running = null, lastQueuedAt = 0, error = '';
    function pending() {
      const queued = [];
      for (let index = 0; index < storage.length; index++) {
        const name = storage.key(index);
        if (!name?.startsWith(changePrefix)) continue;
        const change = read(storage, name);
        if (change && !base.applied.includes(change.id)) queued.push(change);
      }
      return queued.sort((a, b) => a.queuedAt - b.queuedAt || a.id.localeCompare(b.id));
    }
    function state() {
      const cache = read(storage, cacheKey);
      if (cache && cache.revision > base.revision) base = cache;
      const changes = pending();
      return { templates: applyChanges(base.templates, changes), pending: changes.length, error };
    }
    function publish() { changed?.(state()); }
    function record(change) {
      const id = makeId();
      lastQueuedAt = Math.max(Date.now(), lastQueuedAt + 1);
      storage.setItem(changePrefix + id, JSON.stringify({ ...change, id, queuedAt: lastQueuedAt }));
    }
    try {
      if (!storage.getItem(migrationKey)) {
        const legacy = read(storage, legacyKey);
        if (Array.isArray(legacy)) {
          const builtin = new Map(defaults().map(template => [key(template.name), template.id]));
          const templates = legacy.filter(item => typeof item?.name === 'string' && item.name.trim()).map(item => {
            const name = item.name.trim(), nameKey = key(name);
            return { id: builtin.get(nameKey) || 'legacy-' + nameKey, name, rooms: candidates(item.rooms), attendees: candidates(item.attendees) };
          });
          if (templates.length) record({ type: 'import', templates });
        }
        storage.setItem(migrationKey, '1');
      }
    } catch {
      error = '端末に定例を保存できませんでした';
    }

    function accept(snapshot) {
      if (!Number.isInteger(snapshot?.revision) || !Array.isArray(snapshot.applied) ||
          (snapshot.templates !== null && !Array.isArray(snapshot.templates))) throw Error('定例の共有データを取得できませんでした');
      const cache = read(storage, cacheKey);
      if (cache && cache.revision > base.revision) base = cache;
      if (snapshot.revision < base.revision) return;
      base = snapshot;
      try {
        storage.setItem(cacheKey, JSON.stringify(base));
        for (const id of base.applied) storage.removeItem(changePrefix + id);
      } catch {
        // Leave the queued changes intact when the device cache cannot be written.
      }
    }
    async function exchange(method, body) {
      const response = await request('/api/meeting-templates', {
        method, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout?.(12000),
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      });
      if (!response.ok && response.status !== 409) {
        throw Error(response.status === 401 ? 'ログイン後に定例を共有します' : '定例の共有を再試行できます');
      }
      accept(await response.json());
    }
    function refresh() {
      if (running) return running;
      if (!online()) { publish(); return Promise.resolve(); }
      running = (async () => {
        try {
          await exchange('GET');
          for (let attempt = 0; attempt < 6; attempt++) {
            const changes = pending().slice(0, 100);
            if (!changes.length || !online()) break;
            await exchange('POST', {
              revision: base.revision,
              changes,
              templates: applyChanges(base.templates, changes),
              ids: changes.map(change => change.id),
            });
          }
          error = '';
        } catch (cause) {
          error = cause instanceof Error ? cause.message : '定例の共有を再試行できます';
        } finally {
          running = null;
          publish();
        }
      })();
      return running;
    }
    function enqueue(change) {
      record(change);
      publish();
      void refresh();
    }
    function storageChanged(event) {
      if (event.key === cacheKey || event.key?.startsWith(changePrefix)) publish();
    }
    return { state, refresh, enqueue, storageChanged };
  }

  return { create, key, kind, candidates, applyChanges };
})();
