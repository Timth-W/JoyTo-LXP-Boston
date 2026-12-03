"use client";

/**
 * Joy: the voice assistant, JoyTo's flagship feature.
 * Joy greets the person by name, talks about what is planned and suggests outings
 * ("Hello Marie! You have Tea and crosswords tomorrow at 5 pm. Would you like to join…").
 * Each suggestion is a card: a tap (or a "yes" to Joy) opens a confirmation sheet, and only a
 * second tap on the green button books anything.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useI18n } from "@/i18n";
import { activityTurn, ANOTHER_ACTIVITY, DECLINE_ACTIVITY, joyTextIntent } from "@/lib/ai/activity-intent";
import { demoAssistant } from "@/lib/ai/demo";
import type { AssistantRequest, ModelResponse } from "@/lib/ai/schema";
import { toLocalIso } from "@/lib/format";
import {
  joinProposal,
  joyActivityOptions,
  joyMoodProposals,
  joySuggestions,
  proposalsFor,
  visitProposal,
  type Proposal,
} from "@/lib/joy/proposals";
import { joyActivitySearchSchema } from "@/lib/joy/realtime";
import { isFallEmergency } from "@/lib/joy/safety";
import { activityOptionLine, activitySearchReply, agendaReply, greeting, keywords, proposalCard, proposalLine } from "@/lib/joy/script";
import { eligibleActivities, matchesActivitySearch, normalizeSearchText, rankActivitySearch } from "@/lib/matching";
import { activityById, attendees, canRecordJoyMood, seatsLeft, userById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { JoyMood, User } from "@/lib/types";
import { Icon } from "../Icon";
import { JoyCheckIn } from "./JoyCheckIn";
import { JoyConversation } from "./JoyConversation";
import { JoyWave } from "./JoyWave";
import { ProposalSheet, type Confirmation } from "./ProposalSheet";
import { useJoyVoice, type JoyMessage, type JoyStatus } from "./useJoyVoice";

const normalize = (text: string) =>
  ` ${text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z' ]+/g, " ")} `;

const YES =
  / (yes|yeah|yep|ok|okay|sure|please|of course|why not|gladly|oui|ouais|d'accord|daccord|volontiers|avec plaisir|pourquoi pas|bien sur|carrement|go) /;
const NO = / (no|nope|not now|later|something else|another|next|non|pas maintenant|plus tard|autre chose|une autre|suivant) /;
const BYE = / (bye|goodbye|stop|that's all|au revoir|a bientot|arrete|c'est tout) /;
const ACCEPT =
  /^(oui|ouais|yes|yeah|yep|ok|okay|d'accord|volontiers|avec plaisir|sure|why not|pourquoi pas)( (merci|thanks|please|s'il vous plait))?$/;
const FIRST = /^(the first( one)?|la premiere|le premier)$/;
const SECOND = /^(the second( one)?|la deuxieme|la seconde|le deuxieme|le second)$/;

export function JoyScreen({ viewer, seniorId }: { viewer: User; seniorId?: string }) {
  const { state, mutate } = useStore();
  const { t, f, locale } = useI18n();
  const x = useMemo(() => ({ t, f, locale }), [t, f, locale]);

  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [accompanied, setAccompanied] = useState(false);
  const [visitDraft, setVisitDraft] = useState<ReturnType<typeof visitProposal>>();
  const [emergency, setEmergency] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [showText, setShowText] = useState(false);
  const [intro, setIntro] = useState<JoyMessage | null>(null);
  const [mood, setMood] = useState<JoyMood | null>(null);
  const [savingMood, setSavingMood] = useState(false);
  const moodCheckInId = useRef<string>(undefined);
  const textInput = useRef<HTMLInputElement>(null);
  const checkInStart = useRef<HTMLButtonElement>(null);
  const search = useRef<AbortController | null>(null);
  const history = useRef<AssistantRequest["history"]>([]);
  const activityIds = useRef<string[]>([]);
  const seenActivityIds = useRef<string[]>([]);
  const accompaniedRef = useRef(false);
  const savesMood = canRecordJoyMood(viewer, state.delegatedSenior);

  async function chooseMood(nextMood: JoyMood) {
    if (savingMood || mood === nextMood) return;
    if (!savesMood) {
      setMood(nextMood);
      return;
    }
    moodCheckInId.current ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    setSavingMood(true);
    try {
      await mutate("record-joy-mood", { checkInId: moodCheckInId.current, mood: nextMood });
      setMood(nextMood);
    } catch {
      // The shared backend notice explains failed requests.
    } finally {
      setSavingMood(false);
    }
  }

  const showActivities = useCallback((ids: string[], another = false, withCompanion = false) => {
    activityIds.current = ids;
    seenActivityIds.current = another ? [...seenActivityIds.current, ...ids] : ids;
    accompaniedRef.current = withCompanion;
    setAccompanied(withCompanion);
    setExtraIds(ids);
    setFocusId(ids.length === 1 ? `${withCompanion ? "book" : "join"}:${ids[0]}` : null);
  }, []);

  useEffect(() => {
    if (showText && textInput.current?.getClientRects().length) textInput.current.focus();
  }, [showText]);

  useEffect(() => () => search.current?.abort(), []);

  const proposals: Proposal[] = useMemo(() => {
    const base = proposalsFor(state, viewer, seniorId);
    if (visitDraft) base.unshift(visitDraft);
    if (viewer.role !== "senior") return base;
    const eligible = new Set(eligibleActivities(state, viewer).map((a) => a.id));
    const extras = extraIds
      .filter((id) => eligible.has(id))
      .map(
        (id): Proposal =>
          accompanied ? { id: `book:${id}`, kind: "book", seniorId: viewer.id, activityId: id } : joinProposal(state, viewer, id),
      );
    const checkIn = mood ? joyMoodProposals(state, viewer, mood) : [];
    return Array.from(new Map([...extras, ...checkIn, ...base].map((proposal) => [proposal.id, proposal])).values());
  }, [state, viewer, seniorId, extraIds, mood, accompanied, visitDraft]);
  const suggestions = useMemo(() => joySuggestions(proposals), [proposals]);

  const proposalsRef = useRef(proposals);
  const opening = greeting(state, viewer, proposals, x);
  proposalsRef.current = proposals;
  const focusRef = useRef(focusId);
  focusRef.current = focusId;
  const activeSuggestions = useCallback(
    () =>
      visitDraft
        ? [visitDraft]
        : joySuggestions(proposalsRef.current, viewer.role === "senior" ? activityIds.current : null, accompaniedRef.current),
    [viewer.role, visitDraft],
  );

  /* ---------- Understanding the person in demo mode (simple rules + the text AI for seniors) ---------- */

  const findMatch = useCallback(
    (said: string) => {
      const words = new Set(normalize(said).trim().split(/\s+/));
      let best: { p: Proposal; score: number } | null = null;
      for (const p of proposalsRef.current) {
        const score = keywords(p, state, x).filter((k) => words.has(k)).length;
        if (score && (!best || score > best.score)) best = { p, score };
      }
      return best?.p ?? null;
    },
    [state, x],
  );

  const askTextAssistant = useCallback(
    async (message: string, another = false): Promise<string | null> => {
      const body: AssistantRequest = {
        locale,
        message,
        today: toLocalIso(new Date()),
        profile: { firstName: viewer.firstName, interests: viewer.interests, availability: viewer.availability, sector: viewer.sector },
        history: history.current,
        candidates: [],
      };
      const { search: criteria, understood, intent } = activityTurn(body);
      const activities = rankActivitySearch(state, viewer, criteria, undefined, another ? seenActivityIds.current : []).map(
        ({ item }) => item,
      );
      // Reserve room for both price tiers before applying the API's candidate limit.
      body.candidates = [...new Set([...joyActivityOptions(activities), ...activities])].slice(0, 40).map((a) => ({
        id: a.id,
        title: f.text(a.title),
        description: f.text(a.description),
        category: a.category,
        start: a.start,
        place: f.text(a.place),
        sector: a.sector,
        seatsLeft: seatsLeft(state, a),
        attendees: attendees(state, a.id).map((p) => ({ firstName: p.firstName, interests: p.interests })),
      }));
      history.current = [...body.history, { from: "user" as const, text: message }].slice(-10);
      showActivities([], another);
      search.current?.abort();
      const request = new AbortController();
      search.current = request;
      let out: ModelResponse | null = null;
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: request.signal,
        });
        if (res.ok) out = (await res.json()) as ModelResponse;
      } catch {
        // The browser can still match catalogue entries if the assistant request fails.
      }
      if (request.signal.aborted) return null;
      out ??= demoAssistant(body);
      const preferredIds = out.suggestions.map(({ activityId }) => activityId);
      const inferred = { categories: out.intent.categories, days: out.intent.days, moment: out.intent.moment ?? undefined };
      const allowedIds = new Set(
        body.candidates
          .filter(
            (candidate) =>
              understood ||
              (inferred.categories.length && preferredIds.length
                ? matchesActivitySearch(candidate, inferred)
                : preferredIds.includes(candidate.id)),
          )
          .map(({ id }) => id),
      );
      const options = joyActivityOptions(
        activities.filter(({ id }) => allowedIds.has(id)),
        preferredIds,
      );
      showActivities(
        options.map(({ id }) => id),
        another,
        intent.wantsCompanion,
      );
      if (options.length) return activitySearchReply(options, body.today, x, intent.wantsCompanion);
      return out.clarification ? `${out.reply} ${out.clarification}` : out.reply;
    },
    [viewer, state, f, locale, showActivities, x],
  );

  const respond = useCallback(
    async (said: string): Promise<string | null> => {
      if (isFallEmergency(said)) {
        search.current?.abort();
        showActivities([]);
        setVisitDraft(undefined);
        setSheetId(null);
        setEmergency(true);
        return t.joy.fallEmergency;
      }
      setEmergency(false);
      const n = normalize(said);
      const command = n.trim();
      const list = activeSuggestions();
      const focused = list.find((p) => p.id === focusRef.current) ?? null;
      if (BYE.test(n)) {
        window.setTimeout(() => voice.stop(), 3500);
        return t.joy.demo.bye;
      }
      const intent = joyTextIntent(said, history.current);
      if (intent.agenda && viewer.role === "senior") {
        showActivities([]);
        setVisitDraft(undefined);
        return agendaReply(state, viewer, x);
      }
      if (intent.visit && viewer.role !== "companion") {
        const previous = history.current;
        history.current = [...previous, { from: "user" as const, text: said }].slice(-10);
        showActivities([]);
        setVisitDraft(undefined);
        if (viewer.role === "senior" && !intent.visitPurpose) return t.joy.visit.clarify;
        const senior = viewer.role === "senior" ? viewer : userById(state, seniorId);
        const timing = activityTurn({ message: said, history: previous, today: state.now }).search;
        const draft = senior && visitProposal(state, senior, timing);
        if (!draft) return t.joy.visit.noTime;
        setVisitDraft(draft);
        setFocusId(draft.id);
        if (viewer.role === "family") setSheetId(draft.id);
        return proposalLine(draft, state, viewer, x);
      }
      if (viewer.role === "senior") {
        if (ACCEPT.test(command)) {
          const target = focused ?? (list.length === 1 ? list[0] : null);
          if (!target) return list.length ? t.joy.search.choose : t.joy.search.clarify;
          setSheetId(target.id);
          return t.joy.demo.confirmPrompt;
        }
        if (DECLINE_ACTIVITY.test(command)) {
          if (activityIds.current.length) return askTextAssistant(said, true);
          setVisitDraft(undefined);
          showActivities([]);
          return t.joy.search.clarify;
        }
        const selected =
          list.length &&
          (FIRST.test(command)
            ? list[0]
            : SECOND.test(command)
              ? list[1]
              : list.find(
                  (proposal) =>
                    normalizeSearchText(
                      proposal.kind === "book" && proposal.activityId
                        ? f.text(activityById(state, proposal.activityId)?.title ?? "")
                        : proposalCard(proposal, state, viewer, x).title,
                    ).replace(/[.!?]+$/, "") ===
                    normalizeSearchText(said)
                      .trim()
                      .replace(/[.!?]+$/, ""),
                ));
        if (selected) {
          setFocusId(selected.id);
          return proposalLine(selected, state, viewer, x);
        }
        setVisitDraft(undefined);
        return askTextAssistant(said, ANOTHER_ACTIVITY.test(command));
      }
      const match = findMatch(said);
      if (YES.test(n) && !NO.test(n)) {
        const target = match ?? focused ?? list[0];
        if (!target) return t.joy.nothing;
        setFocusId(target.id);
        setSheetId(target.id);
        return t.joy.demo.confirmPrompt;
      }
      if (match) {
        setFocusId(match.id);
        return proposalLine(match, state, viewer, x);
      }
      if (NO.test(n)) {
        const index = focused ? list.indexOf(focused) : -1;
        const next = list[index + 1];
        if (!next) return t.joy.nothing;
        setFocusId(next.id);
        return `${t.joy.demo.next} ${proposalLine(next, state, viewer, x)}`;
      }
      return t.joy.demo.notUnderstood;
    },
    // `voice` is declared below; it is only used inside a timer, after it exists.
    [findMatch, askTextAssistant, state, viewer, x, f, t, seniorId, showActivities, activeSuggestions],
  );

  /* ---------- Tool calls from GPT Realtime ---------- */

  const onFind = useCallback(
    async (args: unknown) => {
      if (viewer.role !== "senior") return [];
      const parsed = joyActivitySearchSchema.safeParse(args);
      if (!parsed.success) {
        showActivities([]);
        return [];
      }
      const { another, clear, ...criteria } = parsed.data;
      if (
        clear ||
        !Object.entries(criteria).some(
          ([key, criterion]) => key !== "throughDate" && (Array.isArray(criterion) ? criterion.length : criterion),
        )
      ) {
        showActivities([]);
        return [];
      }
      const ranked = rankActivitySearch(state, viewer, criteria, undefined, another ? seenActivityIds.current : []);
      const options = joyActivityOptions(ranked.map(({ item }) => item));
      showActivities(
        options.map(({ id }) => id),
        another,
      );
      const now = toLocalIso(new Date());
      return options.map((activity) => ({
        proposal_id: `join:${activity.id}`,
        line: activityOptionLine(activity, now, x),
        price_cents: activity.priceCents,
      }));
    },
    [state, viewer, x, showActivities],
  );

  const voice = useJoyVoice(locale, {
    respond,
    onShow: (id) => {
      if (activeSuggestions().some((p) => p.id === id)) setFocusId(id);
    },
    onOpen: (id) => {
      if (!activeSuggestions().some((p) => p.id === id)) return false;
      setFocusId(id);
      setSheetId(id);
      return true;
    },
    onFind,
  });

  const context = useCallback(
    () => ({
      role: viewer.role,
      firstName: viewer.firstName,
      today: toLocalIso(new Date()).slice(0, 10),
      activityPreferences: history.current.length
        ? activityTurn({
            history: history.current,
            today: toLocalIso(new Date()),
            message: "",
          }).search
        : undefined,
      greeting: opening,
      proposals: (viewer.role === "senior"
        ? [
            ...(visitDraft ? [visitDraft] : joySuggestions(proposals, extraIds, accompanied)),
            ...proposals.filter((proposal) => proposal.kind === "upcoming"),
          ]
        : proposals
      )
        .slice(0, 8)
        .map((p) => {
          const c = proposalCard(p, state, viewer, x);
          return { id: p.id, line: proposalLine(p, state, viewer, x), label: c.title };
        }),
    }),
    [state, viewer, proposals, x, opening, extraIds, accompanied, visitDraft],
  );

  const startVoice = useCallback(() => {
    if (!intro) {
      setIntro({ source: "joy", text: opening, time: Date.now() });
      setFocusId(viewer.role === "senior" ? null : (suggestions[0]?.id ?? null));
    }
    voice.start(context(), !intro);
  }, [voice, context, suggestions, opening, intro, viewer.role]);

  function openWriting() {
    if (!intro) setIntro({ source: "joy", text: opening, time: Date.now() });
    voice.write(intro ? undefined : opening);
    setShowText(true);
  }

  function toggleWriting() {
    if (showText) setShowText(false);
    else openWriting();
  }

  function onConfirmed(c: Confirmation) {
    setSheetId(null);
    setVisitDraft(undefined);
    voice.notify(c.app, c.spoken);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || voice.status === "connecting" || voice.status === "thinking") return;
    setText("");
    void voice.sendText(clean);
  }

  function endConversation() {
    search.current?.abort();
    voice.stop();
    setIntro(null);
    history.current = [];
    showActivities([]);
    setVisitDraft(undefined);
    setEmergency(false);
    moodCheckInId.current = undefined;
    setMood(null);
    setShowText(false);
    setText("");
    window.requestAnimationFrame(() => {
      if (checkInStart.current?.getClientRects().length) checkInStart.current.focus();
    });
  }

  const statusLabel: Record<JoyStatus, string> = {
    off: t.joy.ready,
    connecting: t.joy.connecting,
    speaking: t.joy.speaking,
    listening: t.joy.listening,
    thinking: t.joy.demo.searching,
    waiting: voice.canListen ? t.joy.ready : t.joy.typePlaceholder,
    error: t.joy.error,
  };
  const voiceSession = voice.active && !voice.textOnly;
  const sheet = proposals.find((p) => p.id === sheetId) ?? null;
  const focusedSuggestion = suggestions.slice(2).find((proposal) => proposal.id === focusId);
  const visibleSuggestions = focusedSuggestion ? [suggestions[0], focusedSuggestion] : suggestions.slice(0, 2);
  const seniorConversation = intro && viewer.role === "senior";
  const conversationSuggestions = emergency
    ? []
    : visitDraft
      ? [visitDraft]
      : seniorConversation
        ? joySuggestions(proposals, extraIds, accompanied)
        : visibleSuggestions;
  const recording =
    voiceSession && (voice.mode === "realtime" ? voice.micOn && voice.status !== "connecting" : voice.status === "listening");
  const canSpeak =
    recording ||
    (voice.ready &&
      voice.status !== "thinking" &&
      voice.status !== "connecting" &&
      (!voiceSession || voice.mode === "realtime" || (voice.canListen && voice.status === "waiting")));

  function speakInConversation() {
    setShowText(false);
    if (!voiceSession) startVoice();
    else if (voice.mode === "realtime") voice.toggleMic();
    else if (recording) voice.stopListening();
    else voice.listen();
  }

  function selectProposal(proposal: Proposal) {
    setFocusId(proposal.id);
    setSheetId(proposal.id);
  }

  return (
    <div className="joy-page" data-conversation={Boolean(intro)}>
      <JoyCheckIn
        mood={mood}
        savesMood={savesMood}
        savingMood={savingMood}
        ready={voice.ready}
        startRef={checkInStart}
        onMood={chooseMood}
        onSpeak={startVoice}
        onWrite={openWriting}
      />
      {intro ? (
        <JoyConversation
          viewer={viewer}
          state={state}
          messages={voice.messages}
          intro={intro}
          liveReply={voice.liveReply}
          status={voice.status}
          error={voice.error}
          suggestions={conversationSuggestions}
          onSelect={selectProposal}
          onSpeak={speakInConversation}
          recording={recording}
          canSpeak={canSpeak}
          showText={showText}
          onWrite={toggleWriting}
          text={text}
          onText={setText}
          onSubmit={onSubmit}
          onEnd={endConversation}
        />
      ) : null}
      <header className="joy-page-head">
        <button type="button" className="icon-btn joy-close mobile-ui" aria-label={t.joy.checkIn.back} onClick={endConversation}>
          <Icon name="close" />
        </button>
        <p className="hand">{t.joy.pageEyebrow}</p>
        <h1 className="desktop-ui">{t.joy.pageTitle}</h1>
        <h1 className="mobile-ui">
          <Icon name="sparkle" /> {t.joy.name}
        </h1>
        <p>{t.joy.pageLead}</p>
      </header>
      <section className="joy-stage" aria-label={t.joy.name}>
        <div className="joy-presence">
          <button
            type="button"
            className="joy-orb"
            data-status={voice.error ? "error" : voice.status}
            onClick={voiceSession ? (voice.status === "waiting" && voice.canListen ? voice.listen : undefined) : startVoice}
            aria-label={voiceSession ? statusLabel[voice.status] : t.joy.start}
            disabled={!voice.ready || (voiceSession && !(voice.status === "waiting" && voice.canListen))}
          >
            <JoyWave />
          </button>
          <p className="joy-status" role="status">
            {voice.error ? statusLabel.error : voice.active ? statusLabel[voice.status] : t.joy.idleStatus}
          </p>
        </div>
        <div className="joy-conversation">
          <p className="joy-conversation-label">
            <Icon name="sparkle" size={18} />
            {t.joy.name}
          </p>
          <p className="joy-caption" aria-live="polite">
            {voice.joyLine || opening}
          </p>
          {!voice.active ? <p className="joy-conversation-hint">{t.joy.conversationHint}</p> : null}
          {voice.userLine ? (
            <p className="joy-user">
              <strong>{t.joy.you} :</strong> {voice.userLine}
            </p>
          ) : null}
          {voice.error ? <p className="notice notice-warn small">{voice.error === "mic" ? t.joy.micDenied : t.joy.error}</p> : null}

          {!voiceSession ? (
            <div className="joy-controls">
              <button type="button" className="btn joy-start" onClick={startVoice} disabled={!voice.ready}>
                <Icon name="mic" /> {t.joy.start}
              </button>
              {voice.active ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={endConversation}>
                  <Icon name="close" size={20} /> {t.joy.end}
                </button>
              ) : null}
            </div>
          ) : (
            <div className="joy-controls">
              {voice.mode === "demo" && voice.canListen ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={recording ? voice.stopListening : voice.listen}
                  disabled={voice.status !== "listening" && voice.status !== "waiting"}
                >
                  <Icon name="mic" size={20} /> {recording ? t.joy.conversation.stopListening : t.joy.speak}
                </button>
              ) : null}
              {voice.mode === "realtime" ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={voice.toggleMic} aria-pressed={!voice.micOn}>
                  <Icon name="mic" size={20} /> {voice.micOn ? t.joy.mute : t.joy.unmute}
                </button>
              ) : null}
              <button type="button" className="btn btn-secondary btn-sm" onClick={endConversation}>
                <Icon name="close" size={20} /> {t.joy.end}
              </button>
            </div>
          )}

          <button type="button" className="link-btn joy-write" aria-expanded={showText} onClick={toggleWriting}>
            <Icon name="chat" size={18} /> {t.mobile.typeToJoy}
          </button>
          {showText ? (
            <form className="joy-type" onSubmit={onSubmit}>
              <label htmlFor="joy-text" className="sr-only">
                {t.joy.typePlaceholder}
              </label>
              <input
                id="joy-text"
                ref={textInput}
                disabled={voice.status === "connecting"}
                className="input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t.joy.typePlaceholder}
                autoComplete="off"
                maxLength={300}
              />
              <button
                type="submit"
                className="icon-btn"
                aria-label={t.joy.send}
                disabled={!text.trim() || voice.status === "connecting" || voice.status === "thinking"}
              >
                <Icon name="send" />
              </button>
            </form>
          ) : null}
        </div>
        <p className="joy-trust">
          <Icon name="shield" size={19} />
          {t.joy.confirmationHint}
        </p>
      </section>

      {!emergency && (!seniorConversation || conversationSuggestions.length > 0) && (
        <section className="joy-suggestions" aria-labelledby="joy-proposals">
          <div className="joy-suggestions-head">
            <div className="stack-sm">
              <h2 id="joy-proposals">{t.joy.proposalsTitle}</h2>
              <p>{t.joy.proposalsHint}</p>
            </div>
            <span className="joy-suggestions-note">
              <Icon name="heart" size={18} />
              {t.joy.yourChoice}
            </span>
          </div>
          {conversationSuggestions.length ? (
            <div className="proposal-grid">
              {conversationSuggestions.map((p) => {
                const c = proposalCard(p, state, viewer, x);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`proposal${focusId === p.id ? " focused" : ""}`}
                    data-kind={p.kind}
                    onClick={() => selectProposal(p)}
                  >
                    <span className="proposal-top">
                      <span className="cat-icon" aria-hidden="true">
                        <Icon name={c.icon} />
                      </span>
                      <span className="proposal-kind">{t.joy.proposalKinds[p.kind]}</span>
                    </span>
                    <span className="proposal-body">
                      <span className="proposal-title">{c.title}</span>
                      <span className="proposal-sub">{c.subtitle}</span>
                    </span>
                    <span className="proposal-footer">
                      <span className="proposal-action">{c.action}</span>
                      <Icon name="arrowRight" size={20} />
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="joy-empty">
              <Icon name="leaf" size={32} />
              <p>{t.joy.noProposals}</p>
              <p className="muted">{t.joy.emptyHint}</p>
            </div>
          )}
        </section>
      )}

      {sheet ? <ProposalSheet proposal={sheet} viewer={viewer} onClose={() => setSheetId(null)} onConfirmed={onConfirmed} /> : null}
    </div>
  );
}
