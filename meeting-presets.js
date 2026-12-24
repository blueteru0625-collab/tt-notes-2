window.TTMeetings = (() => {
  'use strict';
  const { create, key, kind, candidates } = window.TTMeetingCatalog;
  const make = (tag, text = '', className = '') => {
    const element = document.createElement(tag);
    element.textContent = text;
    element.className = className;
    return element;
  };
  const button = (text, action, primary = false) => {
    const element = make('button', text, primary ? 'primary-small' : 'secondary-small');
    element.type = 'button';
    element.onclick = action;
    return element;
  };
  const field = (label, control, className = 'meeting-field') => {
    const element = make('label', '', className);
    const caption = document.createTextNode(label);
    if (className === 'meeting-check') element.append(control, caption);
    else element.append(caption, control);
    return element;
  };
  const option = (value, label) => {
    const element = make('option', label);
    element.value = value;
    return element;
  };
  const checkbox = () => { const input = make('input'); input.type = 'checkbox'; return input; };
  const input = type => { const element = make('input'); element.type = type; return element; };

  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  function noteDate(note) {
    const fromTitle = String(note.title ?? '').match(/^\d{4}-\d{2}-\d{2}(?=\s|$)/)?.[0];
    if (validDate(fromTitle)) return fromTitle;
    const created = new Date(note.createdAt || Date.now());
    const date = Number.isNaN(created.getTime()) ? new Date() : created;
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((value, i) => String(value).padStart(i ? 2 : 4, '0')).join('-');
  }

  function meetingTitle(date,name) {
    return date+' ('+'日月火水木金土'[new Date(date+'T00:00:00Z').getUTCDay()]+') '+name;
  }
  function meetingText({ name, date, start, end, room, attendees, includePending }) {
    const lines = ['■会議：' + name];
    const formattedDate = date ? date.split('-').map(Number).map((part, index) => part + ['年', '月', '日'][index]).join('') +
      '(' + '日月火水木金土'[new Date(date + 'T00:00:00Z').getUTCDay()] + ')' : '';
    const time = start ? start + (end ? '～' + end : '') : '';
    let dateTime = [formattedDate, time].filter(Boolean).join(' ');
    if (includePending) dateTime = dateTime ? (formattedDate || '日付未定') + ' ' + (time || '時刻未定') : '未定';
    if (dateTime) lines.push('■日時：' + dateTime);
    if (room || includePending) lines.push('■場所：' + (room || '未定'));
    if (attendees.length || includePending) lines.push('■出席者：' + (attendees.join('、') || '未定'));
    return lines.join('\n');
  }

  function normalizeHints(value) {
    if (!value || typeof value !== 'object') return undefined;
    const id = text => typeof text === 'string' && text.length <= 256 ? text : '';
    return { enabled: value.enabled === true, meeting: id(value.meeting) || 'auto', group: id(value.group) };
  }

  function normalizeDetails(value) {
    if (!value || typeof value !== 'object') return undefined;
    const text = (input, limit) => typeof input === 'string' ? input.trim().replace(/[\r\n]+/g, ' ').slice(0, limit) : '';
    const name = text(value.name, 100);
    if (!name) return undefined;
    const time = input => typeof input === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input) ? input : '';
    const start = time(value.start);
    return {
      templateId: text(value.templateId, 256), name,
      date: typeof value.date === 'string' && validDate(value.date) ? value.date : '',
      start, end: start ? time(value.end) : '', room: text(value.room, 200),
      attendees: candidates(Array.isArray(value.attendees) ? value.attendees.map(name => text(name, 200)) : []).slice(0, 300),
      includePending: value.includePending === true, placement: value.placement === 'last' ? 'last' : 'first',
    };
  }

  function pendingField(label, content) {
    const check = checkbox();
    const group = make('div', '', 'meeting-pending-field');
    const update = () => { content.hidden = check.checked; };
    const set = value => { check.checked = value; update(); };
    check.onchange = update;
    set(true);
    group.append(field(label + 'は未定', check, 'meeting-check'), content);
    return { group, check, set };
  }

  function extraForm(label, add) {
    const form = make('form', '', 'meeting-extra-form');
    const value = input('text'), destination = make('select');
    value.required = true; value.maxLength = 200;
    destination.append(option('once', '今回のみ'), option('save', '定例にも登録'));
    const addButton = make('button', '追加', 'primary-small'); addButton.type = 'submit';
    const actions = make('div', '', 'meeting-actions');
    const close = () => { form.hidden = true; };
    actions.append(button('キャンセル', close), addButton);
    form.append(field(label, value), field('追加先', destination), actions);
    close();
    form.onsubmit = event => {
      event.preventDefault();
      if (value.value.trim() && add(value.value.trim(), destination.value === 'save')) close();
    };
    return {
      form, close, open: button('＋' + label + 'を追加', () => {
        value.value = ''; destination.value = 'once'; form.hidden = false; value.focus();
      }),
    };
  }

  function install({ heading, management, current, rename, insert, remove, notify, makeId,
    hintAnchor, saveHints, saveDetails, meetingInNote }) {
    let templates = [], noteId = '', managerNoteId = '', editing = null, noteFallback = null;
    let oneOff = { rooms: [], attendees: [] };
    let managerKind = 'meeting';
    const menu = make('dialog', '', 'recurring-meeting-dialog'); menu.id = 'recurring-meeting-menu';
    const summary = button('会議', openMenu); summary.id = 'recurring-meeting-button';
    summary.setAttribute('aria-haspopup', 'dialog'); summary.setAttribute('aria-controls', menu.id);
    const head = make('header', '', 'recurring-meeting-head');
    const title = make('h2', '会議情報'); title.id = 'recurring-meeting-title';
    menu.setAttribute('aria-labelledby', title.id);
    head.append(title, button('閉じる', closeMenu));
    const panel = make('div', '', 'recurring-meeting-scroll');
    const select = make('select'), room = make('select'), placement = make('select');
    const date = input('date'), start = input('time'), end = input('time');
    date.required = start.required = true;
    placement.append(option('first', '先頭'), option('last', '末尾'));
    const timeRange = make('div', '', 'meeting-date-time');
    timeRange.append(field('開始時刻', start), field('終了時刻（任意）', end));
    const includePending = checkbox();
    const attendeeChoices = make('fieldset', '', 'meeting-attendees');
    const datePending = pendingField('日付', field('会議の日付', date));
    const timePending = pendingField('時刻', timeRange);
    const attendeesPending = pendingField('出席者', attendeeChoices);
    const options = make('div', '', 'meeting-options');
    const syncStatus = make('p', '', 'meeting-sync-state');
    syncStatus.setAttribute('role', 'status');
    const selected = () => [...templates, noteFallback].find(template => template?.id === select.value);
    const noteIsCurrent = () => current()?.id === noteId;
    function closeMenu() { if (menu.open) menu.close(); }
    function fitMenu() {
      const viewport = window.visualViewport;
      if (!menu.open || !viewport) return;
      menu.style.setProperty('--meeting-viewport-top', viewport.offsetTop + 'px');
      menu.style.setProperty('--meeting-viewport-height', viewport.height + 'px');
    }
    function openMenu() {
      if (!menu.open && prepareNote()) showMenu();
    }
    function showMenu() {
      menu.showModal();
      fitMenu();
      void store.refresh();
    }

    const renameButton = button('タイトルへ反映', () => {
      const meeting = selected(), note = current();
      if (!noteIsCurrent() || !meeting || !note) return;
      if (!datePending.check.checked && (!date.reportValidity() || !validDate(date.value))) return;
      const titleDate = datePending.check.checked ? noteDate(note) : date.value;
      if (rename(meetingTitle(titleDate,meeting.name))) notify('タイトルに反映しました');
    });
    function readDetails() {
      const meeting = selected();
      if (!noteIsCurrent() || !meeting) return null;
      if (!datePending.check.checked && (!date.reportValidity() || !validDate(date.value))) return;
      if (!timePending.check.checked && (!start.reportValidity() || !end.reportValidity())) return;
      return normalizeDetails({
        templateId: meeting === noteFallback ? meeting.templateId : meeting.id,
        name: meeting.name, date: datePending.check.checked ? '' : date.value,
        start: timePending.check.checked ? '' : start.value, end: end.value, room: room.value,
        attendees: attendeesPending.check.checked ? [] : checkedAttendees(), includePending: includePending.checked,
        placement: placement.value,
      });
    }
    const saveNoteButton = button('このメモに保存', () => {
      const details = readDetails();
      if (details && saveDetails(current(), details)) {
        renderHints();
        closeMenu();
        notify('このメモに会議情報を保存しました');
      }
    });
    const insertButton = button('会議情報をメモへ挿入', () => {
      const details = readDetails();
      if (details && insert(meetingText(details), details.placement, details)) {
        renderHints();
        closeMenu();
      }
    }, true);

    const manager = make('dialog', '', 'meeting-manager');
    manager.setAttribute('aria-labelledby', 'meeting-manager-title');
    const managerTitle = make('h2', '定例の登録・編集'); managerTitle.id = 'meeting-manager-title';
    const managerSelect = make('select'), nameInput = input('text'), roomInput = make('textarea'), attendeeInput = make('textarea');
    const keywords = make('textarea'), context = make('textarea');
    nameInput.required = true; nameInput.maxLength = 100;
    roomInput.rows = attendeeInput.rows = keywords.rows = 3;
    context.rows = 2; context.maxLength = 500;
    const managerStatus = make('p', '', 'meeting-sync-state'); managerStatus.setAttribute('role', 'status');
    const managerError = make('p', '', 'meeting-form-error'); managerError.setAttribute('role', 'alert'); managerError.hidden = true;
    const feedback = message => { managerError.textContent = message; managerError.hidden = !message; };
    const managerForm = make('form', '', 'meeting-registration');
    const managerActions = make('div', '', 'meeting-actions');
    const saveOnly = make('button', '会議だけ登録', 'primary-small'); saveOnly.type = 'submit';
    const saveForNote = make('button', '登録してメモに使う', 'primary-small'); saveForNote.type = 'submit';
    managerActions.append(button('キャンセル', () => manager.close()), saveOnly, saveForNote);
    const templateField = field('登録する定例', managerSelect), nameField = field('定例名', nameInput);
    const roomField = field('会議室の候補（1行に1室）', roomInput);
    const attendeeField = field('出席者の候補（1行に1名）', attendeeInput);
    managerForm.append(templateField, nameField, roomField, attendeeField,
      field('認識キーワード（1行に1語句）', keywords), field('会議の概要（文字起こし用）', context),
      managerStatus, managerError, managerActions);
    manager.append(managerTitle, managerForm);
    document.body.append(manager);

    function fillRegistration(id) {
      feedback('');
      editing = templates.find(template => template.id === id) || null;
      nameInput.value = editing?.name || '';
      roomInput.value = editing?.rooms.join('\n') || '';
      attendeeInput.value = editing?.attendees.join('\n') || '';
      keywords.value = editing?.keywords?.join('\n') || '';
      context.value = editing?.context || '';
    }
    function managerChoices(id) {
      managerSelect.replaceChildren(option('', managerKind === 'meeting' ? '新しい定例' : '新しいグループ'),
        ...templates.filter(template => kind(template) === managerKind).map(template => option(template.id, template.name)));
      managerSelect.value = id;
    }
    function openManager(id, fromNote = false, category = 'meeting') {
      managerKind = category;
      const isMeeting = category === 'meeting';
      managerNoteId = fromNote ? noteId : '';
      saveForNote.hidden = !managerNoteId;
      managerTitle.textContent = isMeeting ? '定例の登録・編集' : 'キーワードグループの登録・編集';
      templateField.firstChild.textContent = isMeeting ? '登録する定例' : '登録するグループ';
      nameField.firstChild.textContent = isMeeting ? '定例名' : 'グループ名';
      roomField.hidden = attendeeField.hidden = !isMeeting;
      saveOnly.textContent = isMeeting ? '会議だけ登録' : 'グループを登録';
      managerChoices(id);
      fillRegistration(id);
      closeMenu();
      manager.showModal();
      void store.refresh();
    }
    managerSelect.onchange = () => fillRegistration(managerSelect.value);
    managerForm.onsubmit = event => {
      event.preventDefault();
      const name = nameInput.value.trim();
      if (!name) { feedback('名前を入力してください'); return; }
      if (templates.some(template => kind(template) === managerKind && template.id !== editing?.id && key(template.name) === key(name))) {
        feedback('同じ名前が登録されています'); return;
      }
      const terms = candidates(keywords.value);
      if (terms.length > 100 || terms.some(term => term.length > 80)) {
        feedback('キーワードは100件まで、1件80文字まで登録できます'); return;
      }
      const template = { id: editing?.id || makeId(), name,
        rooms: candidates(roomInput.value), attendees: candidates(attendeeInput.value),
        ...(managerKind === 'vocabulary' ? { kind: managerKind } : {}),
        keywords: terms, context: context.value.trim(),
      };
      if ((!editing && templates.length >= 300) || [template.rooms, template.attendees].some(list => list.length > 300 || list.some(value => value.length > 200))) {
        feedback('登録件数または候補の文字数が上限を超えています'); return;
      }
      if (!save({ type: 'save', before: editing, template }, feedback)) return;
      const useForNote = event.submitter === saveForNote && current()?.id === managerNoteId;
      manager.close();
      notify(managerKind === 'meeting' ? '定例を登録しました' : 'グループを登録しました');
      if (useForNote && prepareNote()) {
        const changed = select.value !== template.id;
        select.value = template.id;
        if (changed) resetSelection();
        showMenu();
      }
    };
    const register = button('新規登録', () => openManager('', true));
    const edit = button('この定例を編集', () => openManager(select.value, true));
    const manage = make('div', '', 'meeting-actions');
    manage.append(register, edit, button('会議情報を削除', () => {
      if (noteIsCurrent() && remove()) closeMenu();
    }), renameButton);
    management.append(button('定例の登録・編集', () => openManager('')));
    const editGroups = () => openManager('', false, 'vocabulary');
    management.append(button('キーワードグループの登録・編集', editGroups));

    function save(change, onError = notify) {
      try { store.enqueue(change); return true; }
      catch { onError('端末に定例を保存できませんでした'); return false; }
    }
    function checkedAttendees() {
      return [...attendeeChoices.querySelectorAll('input:checked')].map(element => element.value);
    }
    function addCandidate(kind, value, permanent) {
      const template = selected();
      if (!noteIsCurrent() || !template) return false;
      const names = new Set(checkedAttendees());
      if (permanent && template === noteFallback) {
        notify('共有の定例に登録する場合は、先に「新規登録」で定例を作成してください');
        return false;
      }
      if (permanent && !template[kind].includes(value)) {
        if (template[kind].length >= 300) { notify('候補の登録件数が上限に達しました'); return false; }
        if (!save({ type: 'candidate', template: { id: template.id, name: template.name }, field: kind, value })) return false;
        notify('定例の候補にも登録しました');
      } else if (!template[kind].includes(value)) {
        oneOff[kind] = [...new Set([...oneOff[kind], value])];
      }
      if (kind === 'attendees') { names.add(value); attendeesPending.set(false); }
      showCandidates(kind === 'rooms' ? value : room.value, names);
      return true;
    }
    const roomExtra = extraForm('会議室', (value, permanent) => addCandidate('rooms', value, permanent));
    const attendeeExtra = extraForm('出席者', (value, permanent) => addCandidate('attendees', value, permanent));
    const actions = make('footer', '', 'recurring-meeting-actions');
    actions.append(saveNoteButton, field('挿入位置', placement), insertButton);
    const roomRow = make('div', '', 'meeting-room-row');
    roomRow.append(field('会議室', room), roomExtra.open);
    const attendeesRow = make('div', '', 'meeting-attendees-row');
    attendeesRow.append(attendeesPending.group, attendeeExtra.open);
    options.append(datePending.group, timePending.group, roomRow, roomExtra.form,
      attendeesRow, attendeeExtra.form, field('未定の項目も「未定」として挿入', includePending, 'meeting-check'));

    function showCandidates(roomValue = '', names = null) {
      const template = selected();
      edit.disabled = !template || template === noteFallback;
      renameButton.disabled = saveNoteButton.disabled = insertButton.disabled = placement.disabled = options.hidden = !template;
      if (!template) return;
      const rooms = [...new Set([...template.rooms, ...oneOff.rooms])];
      room.replaceChildren(option('', '未選択'), ...rooms.map(value => option(value, value)));
      room.value = rooms.includes(roomValue) ? roomValue : '';
      attendeeChoices.replaceChildren(make('legend', '出席者を選択'));
      for (const value of new Set([...template.attendees, ...oneOff.attendees])) {
        const check = checkbox(); check.checked = names ? names.has(value) : true; check.value = value;
        attendeeChoices.append(field(value, check, 'meeting-check'));
      }
      if (!attendeeChoices.querySelector('input')) attendeeChoices.append(make('span', '「＋出席者を追加」で候補を入力できます。'));
    }
    function resetSelection(details) {
      oneOff = { rooms: details?.room ? [details.room] : [], attendees: details?.attendees || [] };
      datePending.set(!details?.date); timePending.set(!details?.start); attendeesPending.set(!details?.attendees.length);
      const note = current();
      date.value = details?.date || (note ? noteDate(note) : '');
      start.value = details?.start || ''; end.value = details?.end || '';
      placement.value = details?.placement || 'first';
      includePending.checked = !!details?.includePending;
      roomExtra.close(); attendeeExtra.close();
      showCandidates(details?.room, details?.attendees.length ? new Set(details.attendees) : null);
    }
    function catalogMeeting(details) {
      if (!details) return undefined;
      const meetings = templates.filter(template => kind(template) === 'meeting');
      return meetings.find(template => template.id === details.templateId) ||
        meetings.find(template => key(template.name) === key(details.name));
    }
    function meetingChoices(previous) {
      const meetings = templates.filter(template => kind(template) === 'meeting');
      if (noteFallback && catalogMeeting(noteFallback)) noteFallback = null;
      if (noteFallback) meetings.push(noteFallback);
      select.replaceChildren(option('', '定例を選択'), ...meetings.map(template =>
        option(template.id, template.name + (template === noteFallback ? '（このメモ）' : ''))));
      const retained = previous && (catalogMeeting(previous) || meetings.find(template => template.id === previous.id));
      select.value = retained?.id || '';
    }
    function applyCatalog(state) {
      const status = state.pending ? '端末に保存済み · 共有待ち ' + state.pending + ' 件' : '';
      for (const node of [syncStatus, managerStatus]) {
        node.textContent = [status, state.error].filter(Boolean).join(' · ');
        node.hidden = !node.textContent;
      }
      if (JSON.stringify(templates) === JSON.stringify(state.templates)) return;
      const previous = selected(), roomValue = room.value, names = new Set(checkedAttendees());
      templates = state.templates;
      meetingChoices(previous);
      managerChoices(editing?.id || '');
      showCandidates(roomValue, names);
      renderHints();
    }
    const hintUI = hintAnchor ? createHintUI() : null;
    const store = create({ changed: applyCatalog, makeId });
    applyCatalog(store.state());
    function prepareNote() {
      const note = current();
      if (!note) return false;
      noteId = note.id;
      const saved = noteDetails(note);
      const match = saved ? catalogMeeting(saved) : titleMeeting(note);
      noteFallback = saved && !match ? { ...saved, id: '__note-meeting', rooms: [] } : null;
      meetingChoices(match || noteFallback);
      resetSelection(saved);
      return true;
    }

    function titleMeeting(note) {
      if (!note) return undefined;
      const meetings = templates.filter(template => kind(template) === 'meeting');
      const date = noteDate(note);
      return meetings.find(template => {
        const title = date + ' ' + template.name + 'メモ';
        return [title,meetingTitle(date,template.name)].some(v=>note.title===v||note.title?.startsWith(v+'_'));
      });
    }
    function noteDetails(note) {
      if (!note) return undefined;
      const stored = normalizeDetails(note.meetingDetails);
      if (stored) return stored;
      const title = titleMeeting(note);
      return normalizeDetails(meetingInNote?.(note, title?.name) || (title && meetingInNote?.(note)));
    }
    function hintsFor(note) {
      const settings = normalizeHints(note?.audioHints);
      if (!settings?.enabled) return undefined;
      const saved = noteDetails(note), automatic = settings.meeting === 'auto';
      const meeting = automatic ? (saved ? catalogMeeting(saved) : titleMeeting(note)) :
        templates.find(template => template.id === settings.meeting && kind(template) === 'meeting');
      const group = templates.find(template => template.id === settings.group && kind(template) === 'vocabulary');
      const matchesSaved = saved && meeting && (saved.templateId === meeting.id || key(saved.name) === key(meeting.name));
      const occurrence = automatic || matchesSaved ? saved : meeting && normalizeDetails(meetingInNote?.(note, meeting.name));
      const attendees = occurrence ? occurrence.attendees : (meeting?.attendees || []);
      const terms = candidates([occurrence?.name || meeting?.name, occurrence?.room, ...attendees.slice(0, 8),
        ...(group?.keywords || []), ...(meeting?.keywords || []), ...attendees.slice(8)])
        .filter(term => term.length <= 80).slice(0, 100);
      const dateTime = occurrence && [occurrence.date, [occurrence.start, occurrence.end].filter(Boolean).join('〜')].filter(Boolean).join(' ');
      const context = [meeting?.context, group?.context, dateTime && '会議日時 ' + dateTime].filter(Boolean).join('\n');
      return terms.length || context ? { terms, context } : undefined;
    }
    function createHintUI() {
      const details = make('details', '', 'audio-hints');
      const summary = make('summary', '認識ヒント', 'outline-btn');
      const enabled = checkbox(), meeting = make('select'), group = make('select');
      const panel = make('div', '', 'audio-hint-options');
      const help = make('p', 'このメモの定例情報や選んだキーワードを文字起こし先へ送ります。Geminiの専用モデルでは登録語を使うと話者分離・単語時刻が省略されます。', 'feedback');
      const saveSelection = () => {
        const note = current();
        if (!note) return;
        saveHints?.(note, { enabled: enabled.checked, meeting: meeting.value, group: group.value });
        summary.textContent = enabled.checked ? '認識ヒント（使用中）' : '認識ヒント';
      };
      for (const control of [enabled, meeting, group]) control.onchange = saveSelection;
      panel.append(field('認識ヒントを使う', enabled, 'meeting-check'), field('定例・出席者', meeting),
        field('キーワードグループ', group), button('グループを登録・編集', editGroups), help);
      details.append(summary, panel);
      hintAnchor.after(details);
      return { details, summary, enabled, meeting, group };
    }
    function renderHints() {
      if (!hintUI) return;
      const note = current(), { details, summary, enabled, meeting, group } = hintUI;
      const settings = normalizeHints(note?.audioHints);
      const automatic = noteDetails(note) || titleMeeting(note);
      details.hidden = !note;
      enabled.checked = !!settings?.enabled;
      summary.textContent = enabled.checked ? '認識ヒント（使用中）' : '認識ヒント';
      const choices = category => templates.filter(template => kind(template) === category).map(template => option(template.id, template.name));
      meeting.replaceChildren(option('auto', automatic ? 'メモから自動 · ' + automatic.name : 'メモから自動'),
        option('none', '使わない'), ...choices('meeting'));
      group.replaceChildren(option('', '指定なし'), ...choices('vocabulary'));
      meeting.value = settings?.meeting || 'auto';
      if (!meeting.value) meeting.value = 'auto';
      group.value = settings?.group || '';
      if (!group.value) group.value = '';
    }

    select.onchange = () => {
      const details = noteDetails(current());
      const match = details && (selected() === noteFallback || catalogMeeting(details)?.id === select.value);
      resetSelection(match ? details : undefined);
    };
    const selection = make('div', '', 'recurring-meeting-selection');
    selection.append(field('定例会議', select), manage);
    panel.append(selection, syncStatus, options);
    menu.append(head, panel, actions);
    document.body.append(menu);
    heading.append(summary);
    const refresh = store.refresh;
    window.addEventListener('online', refresh);
    window.addEventListener('suminote-network', refresh);
    window.addEventListener('storage', store.storageChanged);
    window.visualViewport?.addEventListener('resize', fitMenu, { passive: true });
    window.visualViewport?.addEventListener('scroll', fitMenu, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void refresh(); });
    void refresh();
    return {refresh,renderHints,hintsFor,templates:()=>templates.filter(t=>kind(t)==='meeting'),importTemplates:items=>store.enqueue({type:'import',templates:items})};
  }

  return { install, normalizeHints, normalizeDetails };
})();
