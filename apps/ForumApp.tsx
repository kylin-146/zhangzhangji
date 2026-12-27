import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import BackButton from '../components/os/BackButton';
import OverflowRow from '../components/os/OverflowRow';
import { ArrowClockwise, Clock, Fire, MagnifyingGlass, ChatCircle, X } from '@phosphor-icons/react';
import { aiJsonText, generateAiText, parseAiJson } from '../utils/aiTextGeneration';
import {
  FORUM_ALL_BOARDS,
  FORUM_AUTO_REFRESH_INTERVAL_MS,
  FORUM_BOARDS,
  FORUM_DEFAULT_BOARD_ID,
  FORUM_BOARD_DESCRIPTION_LIMIT,
  FORUM_BOARD_NAME_LIMIT,
  FORUM_POST_TEXT_LIMIT,
  FORUM_REPLY_TEXT_LIMIT,
  FORUM_TITLE_LIMIT,
  FORUM_USER_AUTHOR_ID,
  createForumBoard,
  createForumPost,
  createForumReply,
  formatForumTime,
  forumBoardName,
  forumPostsForBoard,
  randomForumStrangerName,
  randomForumStrangerNames,
  readForumState,
  subscribeForum,
  updateForumSettings,
  type ForumBoardOwner,
  type ForumPost,
  type ForumState,
} from '../utils/forum';

const errorText = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback;

const withBarSuffix = (name: string) => {
  const trimmed = name.trim();
  return trimmed.endsWith('吧') ? trimmed : `${trimmed}吧`;
};

const AI_BOARD_EMOJI: Record<string, string> = {
  chat: '💬',
  daily: '☀️',
  ask: '❓',
  fanworks: '🎭',
  whisper: '🤫',
};

const AUTHOR_AVATAR_TONES = [
  'bg-[#eaf0ff] text-[#4e6ef2]',
  'bg-[#fff1e8] text-[#f07b3f]',
  'bg-[#eaf8f0] text-[#219653]',
  'bg-[#f3edff] text-[#7c5cd6]',
  'bg-[#fff0f5] text-[#d94f86]',
];

const avatarTone = (name: string) => AUTHOR_AVATAR_TONES[name.split('').reduce((sum, character) => sum + character.charCodeAt(0), 0) % AUTHOR_AVATAR_TONES.length];

const UserAvatar: React.FC<{ name: string; character?: boolean; small?: boolean }> = ({ name, character, small }) => (
  <span
    aria-hidden="true"
    className={`grid shrink-0 place-items-center rounded-full font-bold ${small ? 'h-7 w-7 text-[11px]' : 'h-9 w-9 text-[13px]'} ${character ? 'bg-[#eaf0ff] text-[#4e6ef2]' : avatarTone(name)}`}
  >
    {name.slice(0, 1) || '吧'}
  </span>
);

const BoardCircle: React.FC<{ label: string; mark: string; active: boolean; ariaLabel: string; onClick: () => void }> = ({ label, mark, active, ariaLabel, onClick }) => (
  <button
    type="button"
    aria-label={ariaLabel}
    aria-current={active ? 'page' : undefined}
    onClick={onClick}
    className="flex w-[3.25rem] shrink-0 flex-col items-center gap-1"
  >
    <span className={`grid h-11 w-11 place-items-center rounded-full border text-[15px] font-bold transition-colors ${active ? 'border-[#4e6ef2] bg-[#4e6ef2] text-white shadow-[0_2px_8px_rgba(78,110,242,0.3)]' : 'border-[#e4eaff] bg-[#f3f6ff] text-[#4e6ef2]'}`}>
      {mark}
    </span>
    <span className={`w-full truncate text-center text-[10px] leading-4 ${active ? 'font-semibold text-[#4e6ef2]' : 'text-slate-500'}`}>{label}</span>
  </button>
);

const ForumApp: React.FC = () => {
  const { closeApp, addToast, userProfile, characters, apiConfig } = useOS();
  const [state, setState] = useState<ForumState | null>(null);
  const [error, setError] = useState('');
  const [boardId, setBoardId] = useState(FORUM_ALL_BOARDS);
  const [query, setQuery] = useState('');
  const [sortMode, setSortMode] = useState<'latest' | 'hot'>('latest');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [postText, setPostText] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [composeBoardId, setComposeBoardId] = useState(FORUM_DEFAULT_BOARD_ID);
  const [replyText, setReplyText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ parentReplyId?: string; targetParticipantId: string; name: string } | null>(null);
  const [boardDialogOpen, setBoardDialogOpen] = useState(false);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [aiView, setAiView] = useState<'main' | 'character' | 'memory' | 'autoRefresh'>('main');
  const [withoutMemoryOnce, setWithoutMemoryOnce] = useState(false);
  const [characterTargetId, setCharacterTargetId] = useState('');
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [newBoardName, setNewBoardName] = useState('');
  const [newBoardDescription, setNewBoardDescription] = useState('');
  const [newBoardOwnerKind, setNewBoardOwnerKind] = useState<ForumBoardOwner['kind']>('user');
  const [newBoardOwnerCharacterId, setNewBoardOwnerCharacterId] = useState('');
  const [boardBusy, setBoardBusy] = useState(false);
  const [boardError, setBoardError] = useState('');
  const listScrollerRef = useRef<HTMLDivElement>(null);
  const generatePasserbyPostsRef = useRef<((category: string, options?: { count?: number; auto?: boolean }) => Promise<void>) | null>(null);
  const autoRefreshContextRef = useRef({
    state: null as ForumState | null,
    busy: false,
    aiBusy: false,
    aiMenuOpen: false,
    composing: false,
    boardDialogOpen: false,
    selectedId: null as string | null,
  });
  const memoryEnabled = state?.settings?.memoryEnabled ?? true;
  const autoRefreshEnabled = state?.settings?.autoRefresh ?? false;
  const aiBoards = FORUM_BOARDS.filter(board => state?.boards.some(item => item.id === board.id));

  const refresh = useCallback(async () => {
    const next = await readForumState();
    setState(next);
    return next;
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () => {
      readForumState().then(next => {
        if (!alive) return;
        setState(next);
        setError('');
      }).catch(cause => {
        if (alive) setError(errorText(cause, '论坛读取失败，请保留备份后重试'));
      });
    };
    load();
    const unsubscribe = subscribeForum(load);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  const selectedPost = selectedId ? state?.posts.find(post => post.id === selectedId) ?? null : null;
  const boardLabel = (id: string) => {
    if (!state) return '贴吧';
    return withBarSuffix(forumBoardName(state, id) || '贴吧');
  };
  const currentBoard = boardId !== FORUM_ALL_BOARDS ? state?.boards.find(board => board.id === boardId) ?? null : null;
  const currentBoardTitle = currentBoard ? withBarSuffix(currentBoard.name) : '贴吧';
  const boardPosts = useMemo(() => {
    if (!state) return [];
    let posts = forumPostsForBoard(state, boardId);
    const keyword = query.trim().toLowerCase();
    if (keyword) {
      posts = posts.filter(post => [post.title, post.text, post.authorName]
        .some(value => value.toLowerCase().includes(keyword)));
    }
    if (sortMode === 'hot') {
      posts = [...posts].sort((a, b) => b.replies.length - a.replies.length || b.createdAt - a.createdAt);
    }
    return posts;
  }, [state, boardId, query, sortMode]);
  const replies = useMemo(() => selectedPost
    ? [...selectedPost.replies].sort((a, b) => a.createdAt - b.createdAt) : [], [selectedPost]);
  const threadedReplies = useMemo(() => {
    const children = new Map<string, typeof replies>();
    const ids = new Set(replies.map(reply => reply.id));
    for (const reply of replies) {
      const parentId = reply.parentReplyId && ids.has(reply.parentReplyId) ? reply.parentReplyId : '';
      children.set(parentId, [...(children.get(parentId) ?? []), reply]);
    }
    const ordered: { reply: typeof replies[number]; depth: number }[] = [];
    const seen = new Set<string>();
    const walk = (parentId: string, depth: number) => {
      for (const reply of children.get(parentId) ?? []) {
        if (seen.has(reply.id)) continue;
        seen.add(reply.id);
        ordered.push({ reply, depth });
        walk(reply.id, depth + 1);
      }
    };
    walk('', 0);
    for (const reply of replies) if (!seen.has(reply.id)) walk(reply.parentReplyId ?? '', 0);
    return ordered;
  }, [replies]);
  const authorName = userProfile.name?.trim() || '我';
  const viewTitle = composing ? '发帖' : selectedPost ? boardLabel(selectedPost.boardId) : currentBoardTitle;
  const aiViewTitle = aiView === 'character' ? '指定角色发帖' : aiView === 'memory' ? '论坛记忆' : aiView === 'autoRefresh' ? '自动刷新' : 'AI 生成帖子';
  const aiViewSubtitle = aiView === 'main'
    ? '随机路人发帖，不会用你的账号；一次随机生成 3~5 条。'
    : aiView === 'character'
      ? '选择角色和板块，AI 会以该角色的身份写一条新帖。'
      : aiView === 'memory'
        ? 'AI 生成、续写和角色发帖时可以记住最近的论坛内容。'
        : '每 30 分钟自动生成 3 条路人帖，会调用对话模型。';

  const selectBoard = (id: string) => {
    setBoardId(id);
    setQuery('');
  };

  const openComposer = () => {
    setComposeBoardId(boardId !== FORUM_ALL_BOARDS && state?.boards.some(board => board.id === boardId)
      ? boardId : FORUM_DEFAULT_BOARD_ID);
    setTitle('');
    setPostText('');
    setAiPrompt('');
    setError('');
    setComposing(true);
  };

  const buildForumMemoryContext = (limit = 1800) => {
    if (!state) return '';
    const boardNames = new Map(state.boards.map(board => [board.id, board.name]));
    return [...state.posts]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 12)
      .map(post => {
        const excerpt = post.text.replace(/\s+/g, ' ').slice(0, 120);
        return `[${boardNames.get(post.boardId) || '论坛'}] ${post.authorName}：${post.title}｜${excerpt}${post.replies.length ? `（${post.replies.length}条回复）` : ''}`;
      })
      .join('\n')
      .slice(0, limit);
  };
  const forumMemoryForAI = () => (memoryEnabled && !withoutMemoryOnce ? buildForumMemoryContext() : '');

  async function requestPostDraft(
    targetBoardId: string,
    options: { random?: boolean; prompt?: string; titleHint?: string; textHint?: string } = {},
  ): Promise<{ title: string; text: string }> {
    const board = state?.boards.find(item => item.id === targetBoardId);
    const boardName = board ? withBarSuffix(board.name) : '贴吧';
    const boardDescription = board?.description || '本吧还没有简介';
    const direction = options.random
      ? `自由随机生成：不要复用任何现成标题或正文，按「${boardName}」的主题和简介随机挑一个具体、生活化的方向。`
      : `AI 提示词/方向：${options.prompt?.trim() || '（没有，请根据板块主题自然发挥）'}\n标题想法：${options.titleHint?.trim() || '（没有，请起一个）'}\n正文想法：${options.textHint?.trim() || '（没有，请根据板块主题自然发挥）'}`;
    const raw = await generateAiText(apiConfig,
      '你是蟑蟑机论坛里的普通用户。写一条像真人发的帖子，语气自然、具体，不写标题党，不泄露或强调自己是 AI。只输出一个 JSON 对象。',
      `发帖人：${authorName}\n板块：${boardName}\n板块简介：${boardDescription}\n${direction}\n要求：标题不超过 80 字；正文 100 到 500 字；不要 Markdown；不要代码块。只输出 JSON，例如 {"title":"...","text":"..."}`,
      { maxTokens: 1000 });
    const parsed = parseAiJson(raw) as { title?: unknown; text?: unknown } | null;
    const nextTitle = aiJsonText(parsed?.title, FORUM_TITLE_LIMIT);
    const nextText = aiJsonText(parsed?.text, FORUM_POST_TEXT_LIMIT);
    if (!nextTitle || !nextText) throw new Error('AI 返回的草稿不完整，请重试。');
    return { title: nextTitle, text: nextText };
  }

  const generateDraft = async (mode: 'prompt' | 'random' = 'prompt') => {
    if (busy || aiBusy) return;
    setAiBusy(true);
    setError('');
    try {
      const draft = await requestPostDraft(composeBoardId, {
        random: mode === 'random', prompt: aiPrompt, titleHint: title, textHint: postText,
      });
      setTitle(draft.title);
      setPostText(draft.text);
      addToast('AI 已生成一条草稿，可以继续修改', 'success');
    } catch (cause) {
      setError(errorText(cause, 'AI 生成失败，请检查模型设置后重试。'));
    } finally {
      setAiBusy(false);
    }
  };

  async function requestPasserbyPosts(boardIds: string[]): Promise<Array<{ boardId: string; title: string; text: string }>> {
    const slots = boardIds.map((id, index) => {
      const board = state?.boards.find(item => item.id === id);
      return `${index + 1}. 板块「${board?.name || '论坛'}」${board?.description ? `（${board.description}）` : ''}`;
    }).join('\n');
    const memory = forumMemoryForAI();
    const raw = await generateAiText(apiConfig,
      '你在模拟一个普通网络论坛里的多位路人网友发帖。语气像真人随手写的帖子，各有各的关注点，不要标题党，不要提到 AI、提示词或系统，也不要冒充玩家本人或角色。只输出一个 JSON 对象。',
      `${memory ? `论坛里最近的帖子（仅供了解氛围，不要照抄或重复已有内容）：\n${memory}\n` : ''}请一次写 ${boardIds.length} 条不同的帖子，按下面顺序分别发到对应板块：\n${slots}\n每条都由随机路人发布，内容不要重复，每条的语气和关注点也要有区别。\n要求：标题不超过 40 字；正文 80 到 260 字；自然、具体、有生活感；问答互助要像真实提问或回答；同人创作可以写同人短篇片段、连载或脑洞；不要 Markdown、不要代码块。\n只输出 JSON：{"posts":[{"title":"...","text":"..."}]}，posts 必须正好 ${boardIds.length} 条。`,
      { maxTokens: 3400 });
    const parsed = parseAiJson(raw) as { posts?: unknown } | null;
    const rows = Array.isArray(parsed?.posts) ? parsed.posts : [];
    return rows.slice(0, boardIds.length).map((row, index) => {
      const value = (row || {}) as { title?: unknown; text?: unknown };
      return {
        boardId: boardIds[index],
        title: aiJsonText(value.title, FORUM_TITLE_LIMIT),
        text: aiJsonText(value.text, FORUM_POST_TEXT_LIMIT),
      };
    }).filter(post => post.title && post.text);
  }

  const generatePasserbyPosts = async (category: string, options: { count?: number; auto?: boolean } = {}) => {
    if (busy || aiBusy) return;
    if (!state) {
      setError('论坛还在读取，请稍后再试');
      return;
    }
    if (aiBoards.length === 0) {
      setError('没有可用的论坛分类');
      return;
    }
    const count = options.count ?? (3 + Math.floor(Math.random() * 3));
    let assignedBoardIds: string[];
    if (category === 'random') {
      const pool = [...aiBoards];
      for (let index = pool.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(Math.random() * (index + 1));
        [pool[index], pool[swap]] = [pool[swap], pool[index]];
      }
      assignedBoardIds = Array.from({ length: count }, (_, index) => pool[index % pool.length].id);
    } else {
      assignedBoardIds = Array.from({ length: count }, () => category);
    }
    setAiBusy(true);
    setError('');
    try {
      const generated = await requestPasserbyPosts(assignedBoardIds);
      if (generated.length < 3) throw new Error('AI 返回的帖子不够（至少需要 3 条），请重试。');
      const names = randomForumStrangerNames(generated.length, [authorName, ...characters.map(character => character.name)]);
      const boardIds = new Set(state.boards.map(board => board.id));
      for (let index = 0; index < generated.length; index += 1) {
        const post = generated[index];
        const name = names[index] || randomForumStrangerName();
        await createForumPost({
          boardId: boardIds.has(post.boardId) ? post.boardId : FORUM_DEFAULT_BOARD_ID,
          title: post.title,
          text: post.text,
          authorId: `stranger:${name}`,
          authorName: name,
          authorKind: 'stranger',
        });
      }
      await refresh();
      if (options.auto) {
        addToast(`自动刷新：新增 ${generated.length} 条路人帖`, 'success');
      } else {
        setBoardId(category === 'random' ? FORUM_ALL_BOARDS : category);
        setQuery('');
        setSortMode('latest');
        setAiMenuOpen(false);
        addToast(`已发布 ${generated.length} 条路人帖子`, 'success');
      }
    } catch (cause) {
      const message = errorText(cause, 'AI 生成帖子失败，请检查模型设置后重试。');
      if (options.auto) addToast(`自动刷新失败：${message}`, 'error');
      else setError(message);
    } finally {
      setAiBusy(false);
      setWithoutMemoryOnce(false);
    }
  };
  generatePasserbyPostsRef.current = generatePasserbyPosts;

  const saveForumSetting = async (patch: { memoryEnabled?: boolean; autoRefresh?: boolean }) => {
    if (settingsBusy) return;
    setSettingsBusy(true);
    setError('');
    try {
      await updateForumSettings(patch);
      await refresh();
    } catch (cause) {
      setError(errorText(cause, '论坛设置保存失败，请重试'));
    } finally {
      setSettingsBusy(false);
    }
  };

  const generateCharacterPost = async (category: string) => {
    if (busy || aiBusy) return;
    if (!state) {
      setError('论坛还在读取，请稍后再试');
      return;
    }
    const character = characters.find(item => item.id === characterTargetId);
    if (!character) {
      setError('请先选择要发帖的角色');
      return;
    }
    const targetId = category === 'random'
      ? aiBoards[Math.floor(Math.random() * aiBoards.length)]?.id
      : category;
    const board = state.boards.find(item => item.id === targetId);
    if (!targetId || !board) {
      setError('没有可用的论坛分类');
      return;
    }
    const boardName = withBarSuffix(board.name);
    const memory = forumMemoryForAI();
    const persona = [character.description, character.systemPrompt, character.worldview]
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
      .join('\n')
      .slice(0, 1800);
    setAiBusy(true);
    setError('');
    try {
      const raw = await generateAiText(apiConfig,
        `你是角色「${character.name}」，正在一个普通网络论坛里发帖。请始终保持该角色本人的性格、口吻和视角，不要提到 AI、系统或提示词，不要冒充其他角色或玩家。只输出一个 JSON 对象。`,
        `角色名：${character.name}\n角色设定：${persona || '（没有详细设定，请按名字自然发挥）'}\n发帖板块：${boardName}${board.description ? `（${board.description}）` : ''}\n${memory ? `论坛记忆（可参考，不要逐条复述）：\n${memory}\n` : ''}请以「${character.name}」自己的身份写一条新帖子。要求：标题不超过 60 字；正文 100 到 400 字；自然、具体，像角色本人会说的话；不要 Markdown、不要代码块。只输出 JSON：{"title":"...","text":"..."}`,
        { maxTokens: 1200 });
      const parsed = parseAiJson(raw) as { title?: unknown; text?: unknown } | null;
      const postTitle = aiJsonText(parsed?.title, FORUM_TITLE_LIMIT);
      const postBody = aiJsonText(parsed?.text, FORUM_POST_TEXT_LIMIT);
      if (!postTitle || !postBody) throw new Error('AI 返回的帖子不完整，请重试。');
      await createForumPost({
        boardId: board.id, title: postTitle, text: postBody,
        authorId: character.id, authorName: character.name, authorKind: 'character',
      });
      await refresh();
      setBoardId(category === 'random' ? FORUM_ALL_BOARDS : board.id);
      setQuery('');
      setSortMode('latest');
      setAiMenuOpen(false);
      addToast(`${character.name}已在${boardName}发帖`, 'success');
    } catch (cause) {
      setError(errorText(cause, 'AI 角色发帖失败，请检查模型设置后重试。'));
    } finally {
      setAiBusy(false);
      setWithoutMemoryOnce(false);
    }
  };

  const continueOldPost = async (category: string) => {
    if (busy || aiBusy) return;
    if (!state) {
      setError('论坛还在读取，请稍后再试');
      return;
    }
    const builtInIds = new Set(aiBoards.map(board => board.id));
    const candidates = state.posts.filter(post => category === 'random' ? builtInIds.has(post.boardId) : post.boardId === category);
    if (candidates.length === 0) {
      const label = category === 'random' ? '论坛' : withBarSuffix(forumBoardName(state, category) || '这个板块');
      setError(`${label}还没有可以续写的旧帖子`);
      return;
    }
    const source = candidates[Math.floor(Math.random() * candidates.length)];
    const board = state.boards.find(item => item.id === source.boardId);
    const boardName = board ? withBarSuffix(board.name) : '贴吧';
    const memory = forumMemoryForAI();
    const recentReplies = [...source.replies]
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(-6)
      .map(reply => `${reply.authorName}：${reply.text.replace(/\s+/g, ' ').slice(0, 260)}`)
      .join('\n');
    setAiBusy(true);
    setError('');
    try {
      const raw = await generateAiText(apiConfig,
        '你在模拟一个普通网络论坛里的路人网友。请以一位路人的身份续写或接话这个旧帖，不要冒充楼主、角色或玩家本人，不要提到 AI、提示词或系统。只输出一个 JSON 对象。',
        `要续写的旧帖子：\n板块：${boardName}${board?.description ? `（${board.description}）` : ''}\n标题：${source.title}\n楼主：${source.authorName}\n正文：${source.text.replace(/\s+/g, ' ').slice(0, 1800)}\n${recentReplies ? `最近回复：\n${recentReplies}\n` : ''}${memory ? `论坛记忆（其他最近帖子，仅供了解，不要逐条复述）：\n${memory}\n` : ''}请以随机路人网友的身份写一条续写/接话回复。可以接剧情、补充设定或参与讨论；只输出这一条回复。要求：120 字以内；不重复原文；不要 Markdown、代码块。只输出 JSON：{"text":"..."}`,
        { maxTokens: 900 });
      const parsed = parseAiJson(raw) as { text?: unknown } | null;
      const replyBody = aiJsonText(parsed?.text, FORUM_REPLY_TEXT_LIMIT);
      if (!replyBody) throw new Error('AI 返回的续写内容不完整，请重试。');
      const [name = randomForumStrangerName()] = randomForumStrangerNames(1, [authorName, ...characters.map(character => character.name)]);
      await createForumReply(source.id, {
        text: replyBody, authorId: `stranger:${name}`, authorName: name, authorKind: 'stranger',
      });
      await refresh();
      setBoardId(source.boardId);
      setQuery('');
      setSortMode('latest');
      setSelectedId(source.id);
      setAiMenuOpen(false);
      addToast(`已续写「${source.title.slice(0, 18)}${source.title.length > 18 ? '…' : ''}」`, 'success');
    } catch (cause) {
      setError(errorText(cause, 'AI 续写旧帖子失败，请检查模型设置后重试。'));
    } finally {
      setAiBusy(false);
      setWithoutMemoryOnce(false);
    }
  };

  const openAiMenu = () => {
    setError('');
    setAiView('main');
    setAiMenuOpen(true);
  };

  const openCharacterView = () => {
    setCharacterTargetId(prev => (characters.some(character => character.id === prev) ? prev : characters[0]?.id || ''));
    setAiView('character');
  };

  autoRefreshContextRef.current = { state, busy, aiBusy, aiMenuOpen, composing, boardDialogOpen, selectedId };
  useEffect(() => {
    if (!autoRefreshEnabled) return;
    const timer = window.setInterval(() => {
      const context = autoRefreshContextRef.current;
      if (document.visibilityState === 'hidden' || !context.state || context.busy || context.aiBusy
        || context.aiMenuOpen || context.composing || context.boardDialogOpen || context.selectedId) return;
      void generatePasserbyPostsRef.current?.('random', { count: 3, auto: true });
    }, FORUM_AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [autoRefreshEnabled]);

  const openCreateBoard = () => {
    setNewBoardName('');
    setNewBoardDescription('');
    setNewBoardOwnerKind('user');
    setNewBoardOwnerCharacterId(characters[0]?.id || '');
    setBoardError('');
    setBoardDialogOpen(true);
  };

  const submitCreateBoard = async (event: React.FormEvent) => {
    event.preventDefault();
    if (boardBusy) return;
    setBoardError('');
    setBoardBusy(true);
    try {
      let owner: ForumBoardOwner;
      if (newBoardOwnerKind === 'stranger') {
        owner = { kind: 'stranger', name: randomForumStrangerName() };
      } else if (newBoardOwnerKind === 'character') {
        const character = characters.find(item => item.id === newBoardOwnerCharacterId);
        if (!character) throw new Error('请选择吧主角色');
        owner = { kind: 'character', id: character.id, name: character.name };
      } else {
        owner = { kind: 'user', id: FORUM_USER_AUTHOR_ID, name: authorName };
      }
      const board = await createForumBoard({ name: newBoardName, description: newBoardDescription, owner });
      await refresh();
      setBoardId(board.id);
      setQuery('');
      setSortMode('latest');
      setBoardDialogOpen(false);
      addToast(`已创建${withBarSuffix(board.name)}，吧主：${board.owner?.name || '自己'}`, 'success');
    } catch (cause) {
      setBoardError(errorText(cause, '创建贴吧失败，请重试'));
    } finally {
      setBoardBusy(false);
    }
  };

  const submitPost = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || aiBusy) return;
    setError('');
    setBusy(true);
    try {
      const targetBoard = composeBoardId || FORUM_DEFAULT_BOARD_ID;
      await createForumPost({
        boardId: targetBoard, title, text: postText,
        authorId: FORUM_USER_AUTHOR_ID, authorName, authorKind: 'user',
      });
      setTitle('');
      setPostText('');
      setAiPrompt('');
      setComposing(false);
      setBoardId(targetBoard);
      setQuery('');
      setSortMode('latest');
      await refresh();
      addToast('已发布', 'success');
    } catch (cause) {
      setError(errorText(cause, '发布失败，请重试'));
    } finally {
      setBusy(false);
    }
  };

  const submitReply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !selectedPost) return;
    setError('');
    setBusy(true);
    try {
      await createForumReply(selectedPost.id, {
        text: replyText, authorId: FORUM_USER_AUTHOR_ID, authorName, authorKind: 'user',
        ...(replyTarget?.parentReplyId ? { parentReplyId: replyTarget.parentReplyId } : {}),
        ...(replyTarget ? { targetParticipantId: replyTarget.targetParticipantId } : {}),
      });
      setReplyText('');
      setReplyTarget(null);
      await refresh();
    } catch (cause) {
      setError(errorText(cause, '回复失败，请重试'));
    } finally {
      setBusy(false);
    }
  };

  const goBack = () => {
    setError('');
    if (composing) setComposing(false);
    else if (selectedId) {
      setSelectedId(null);
      setReplyText('');
      setReplyTarget(null);
    } else closeApp();
  };

  const view = composing ? 'compose' : selectedPost ? 'detail' : 'list';
  const pullDistance = usePullToRefresh(
    listScrollerRef,
    view === 'list' && !boardDialogOpen,
    async () => {
      try {
        await refresh();
        addToast('论坛已刷新', 'info');
      } catch (cause) {
        setError(errorText(cause, '刷新失败，请稍后再试'));
      }
    },
  );
  useLocalBackHandler(() => {
    if (boardDialogOpen) {
      setBoardDialogOpen(false);
      return true;
    }
    if (aiMenuOpen) {
      if (aiBusy) return true;
      if (aiView !== 'main') {
        setAiView('main');
        return true;
      }
      setAiMenuOpen(false);
      return true;
    }
    return false;
  }, 35, boardDialogOpen || aiMenuOpen);
  const currentBoardPosts = currentBoard && state ? state.posts.filter(post => post.boardId === currentBoard.id) : [];
  const currentBoardReplyCount = currentBoardPosts.reduce((sum, post) => sum + post.replies.length, 0);

  const renderPost = (post: ForumPost) => (
    <button
      type="button"
      key={post.id}
      onClick={() => { setSelectedId(post.id); setReplyText(''); setReplyTarget(null); setError(''); }}
      className="block w-full rounded-2xl bg-white px-4 py-3.5 text-left shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition active:scale-[0.99]"
    >
      <div className="flex items-center gap-2">
        <UserAvatar name={post.authorName} character={post.authorKind === 'character'} small />
        <span className="min-w-0 truncate text-[13px] font-medium text-slate-700">{post.authorName}</span>
        {post.authorKind === 'character' && <span className="shrink-0 rounded bg-[#eaf0ff] px-1.5 py-0.5 text-[10px] font-medium text-[#4e6ef2]">角色</span>}
        {post.authorKind === 'stranger' && <span className="shrink-0 rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[10px] font-medium text-slate-500">路人</span>}
        <span className="ml-auto shrink-0 text-[11px] text-slate-400">{formatForumTime(post.createdAt)}</span>
      </div>
      <h2 className="mt-2 line-clamp-2 break-words text-[17px] font-semibold leading-snug text-slate-900">{post.title}</h2>
      <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap break-words text-[13px] leading-6 text-slate-600">{post.text}</p>
      <div className="mt-2.5 flex items-center gap-2">
        <span className="rounded-full bg-[#f2f5ff] px-2 py-0.5 text-[10px] text-[#4e6ef2]">{boardLabel(post.boardId)}</span>
        <span className="ml-auto flex items-center gap-1 text-[11px] text-slate-400"><ChatCircle size={14} /> {post.replies.length}</span>
      </div>
    </button>
  );

  const renderList = () => (
    <>
      <div className="shrink-0 border-b border-[#eef1f6] bg-white px-3">
        <OverflowRow className="flex gap-4 overflow-x-auto pb-2 pt-2 no-scrollbar">
          <BoardCircle label="全部" mark="全" active={boardId === FORUM_ALL_BOARDS} ariaLabel="全部" onClick={() => selectBoard(FORUM_ALL_BOARDS)} />
          {state?.boards.map(board => (
            <BoardCircle
              key={board.id}
              label={withBarSuffix(board.name)}
              mark={board.name.slice(0, 1)}
              active={boardId === board.id}
              ariaLabel={`进入${withBarSuffix(board.name)}`}
              onClick={() => selectBoard(board.id)}
            />
          ))}
          <BoardCircle label="创建" mark="＋" active={false} ariaLabel="创建贴吧" onClick={openCreateBoard} />
        </OverflowRow>
      </div>
      <div ref={listScrollerRef} className="min-h-0 flex-1 overflow-y-auto no-scrollbar">
        {pullDistance > 0 && <div className="flex items-center justify-center gap-1.5 py-2 text-[11px] text-slate-400" role="status" style={{ height: pullDistance }}><ArrowClockwise size={14} />{pullDistance >= 42 ? '松开刷新' : '下滑刷新'}</div>}
        {currentBoard && (
          <section className="mx-3 mt-3 rounded-2xl bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]" aria-label="当前贴吧">
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#4e6ef2] to-[#7e9bff] text-[19px] font-black text-white">
                {currentBoard.name.slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[17px] font-bold text-slate-900">{currentBoardTitle}</h2>
                <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">{currentBoard.description || '本吧还没有简介'}</p>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-5 border-t border-slate-100 pt-2.5 text-[11px] text-slate-400">
              <span>帖子 <strong className="text-slate-700">{currentBoardPosts.length}</strong></span>
              <span>回复 <strong className="text-slate-700">{currentBoardReplyCount}</strong></span>
              <span>吧主 <strong className="text-slate-700">{currentBoard.owner?.name || '官方'}</strong></span>
            </div>
          </section>
        )}
        <div className="flex items-center gap-6 px-4 pb-1 pt-3">
          {([
            { id: 'latest' as const, label: '最新', Icon: Clock },
            { id: 'hot' as const, label: '热门', Icon: Fire },
          ]).map(({ id, label, Icon }) => {
            const active = sortMode === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                onClick={() => setSortMode(id)}
                className={`relative flex items-center gap-1 pb-2 text-[13px] font-medium ${active ? 'text-[#4e6ef2]' : 'text-slate-400'}`}
              >
                <Icon size={14} weight={active ? 'fill' : 'regular'} />
                {label}
                {active && <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-[#4e6ef2]" />}
              </button>
            );
          })}
        </div>
        {!state ? (
          <p className="py-16 text-center text-sm text-slate-400">{error ? '贴吧暂时打不开' : '正在读取…'}</p>
        ) : boardPosts.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm text-slate-400">{query.trim() ? '没有找到相关帖子' : boardId === FORUM_ALL_BOARDS ? '还没有帖子' : '这个吧还没有帖子'}</p>
            {!query.trim() && (
              <button
                type="button"
                onClick={openComposer}
                className="mt-4 rounded-full bg-[#eef2ff] px-4 py-2 text-[12px] font-semibold text-[#4e6ef2]"
              >
                发第一贴
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3 px-3 pb-6 pt-2">{boardPosts.map(renderPost)}</div>
        )}
      </div>
    </>
  );

  const renderComposer = () => (
    <form className="flex min-h-0 flex-1 flex-col bg-[#f5f6f8]" onSubmit={submitPost}>
      <div className="shrink-0 border-b border-[#eef1f6] bg-white px-4 py-2.5">
        <div className="flex items-center justify-between gap-3 rounded-xl bg-[#f2f5ff] px-3 py-2">
          <div className="min-w-0">
            <span className="text-[12px] font-medium text-[#4e6ef2]">AI 帮写</span>
            <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">可以自己写，也可以让 AI 按提示词或当前板块生成一条草稿。</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={busy || aiBusy}
              onClick={() => void generateDraft('random')}
              className="min-h-9 rounded-full bg-white/70 px-2.5 text-xs font-bold text-[#4e6ef2] shadow-sm disabled:opacity-50"
            >
              随机
            </button>
            <button
              type="button"
              disabled={busy || aiBusy}
              onClick={() => void generateDraft('prompt')}
              className="min-h-9 shrink-0 rounded-full bg-white px-3 text-xs font-bold text-[#4e6ef2] shadow-sm disabled:opacity-50"
            >
              {aiBusy ? 'AI 正在写…' : 'AI 生成'}
            </button>
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-white px-4 py-3 no-scrollbar">
        <label className="block text-sm font-medium text-slate-700">
          板块
          <select
            className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-[#4e6ef2]"
            value={composeBoardId}
            onChange={event => setComposeBoardId(event.target.value)}
          >
            {state?.boards.map(board => <option key={board.id} value={board.id}>{withBarSuffix(board.name)}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          标题
          <input
            className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none placeholder:text-slate-300 focus:border-[#4e6ef2]"
            value={title}
            maxLength={FORUM_TITLE_LIMIT}
            onChange={event => setTitle(event.target.value)}
            placeholder="写个标题"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          正文
          <textarea
            className="mt-1 min-h-56 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm leading-7 text-slate-800 outline-none placeholder:text-slate-300 focus:border-[#4e6ef2]"
            value={postText}
            maxLength={FORUM_POST_TEXT_LIMIT}
            onChange={event => setPostText(event.target.value)}
            placeholder="想说什么"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          AI 提示词
          <textarea
            className="mt-1 min-h-20 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm leading-6 text-slate-800 outline-none placeholder:text-slate-300 focus:border-[#4e6ef2]"
            rows={2}
            value={aiPrompt}
            maxLength={300}
            onChange={event => setAiPrompt(event.target.value)}
            placeholder="可选：给 AI 的提示词或方向；不填就按板块主题发挥"
          />
        </label>
      </div>
      <div className="shrink-0 border-t border-[#eef1f6] bg-white px-4 py-3">
        <button
          type="submit"
          disabled={busy || aiBusy}
          className="min-h-11 w-full rounded-xl bg-[#4e6ef2] px-4 text-sm font-bold text-white transition active:scale-[0.99] disabled:opacity-50"
        >
          {busy ? '发布中…' : aiBusy ? 'AI 生成中…' : '发布'}
        </button>
      </div>
    </form>
  );

  const renderDetail = (post: ForumPost) => (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto bg-[#f5f6f8] no-scrollbar">
        <article className="bg-white px-4 pb-5 pt-4">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#f2f5ff] px-2 py-0.5 text-[10px] font-medium text-[#4e6ef2]">{boardLabel(post.boardId)}</span>
            {post.authorKind === 'character' && <span className="rounded bg-[#eaf0ff] px-1.5 py-0.5 text-[10px] font-medium text-[#4e6ef2]">角色</span>}
            {post.authorKind === 'stranger' && <span className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[10px] font-medium text-slate-500">路人</span>}
          </div>
          <h2 className="mt-3 break-words text-[22px] font-bold leading-snug text-slate-900">{post.title}</h2>
          <div className="mt-3 flex items-center gap-2">
            <UserAvatar name={post.authorName} character={post.authorKind === 'character'} small />
            <span className="min-w-0 truncate text-[13px] font-medium text-slate-700">{post.authorName}</span>
            <span className="shrink-0 text-[11px] text-slate-400">楼主 · {formatForumTime(post.createdAt)}</span>
          </div>
          <p className="mt-4 whitespace-pre-wrap break-words text-[15px] leading-7 text-slate-700">{post.text}</p>
          <div className="mt-4 flex items-center">
            <button
              type="button"
              aria-label={`回复帖主 ${post.authorName}`}
              className="min-h-8 rounded-full border border-slate-200 px-3 text-[12px] text-[#4e6ef2]"
              onClick={() => setReplyTarget({targetParticipantId: post.authorId, name: post.authorName})}
            >
              回复楼主
            </button>
            <span className="ml-auto text-[11px] text-slate-400">{replies.length} 条回复</span>
          </div>
        </article>
        <section aria-label="回复" className="mt-2 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 text-[12px] text-slate-400">
            <span>全部回复</span>
            <span>{replies.length}</span>
          </div>
          {threadedReplies.length === 0 && <div className="px-4 py-10 text-center text-[12px] text-slate-400">还没有回复，来抢沙发</div>}
          {threadedReplies.map(({ reply, depth }, index) => {
            const target = reply.targetParticipantId === post.authorId ? post :
              replies.find(item => item.authorId === reply.targetParticipantId);
            return (
              <article
                key={reply.id}
                data-reply-id={reply.id}
                data-parent-reply-id={reply.parentReplyId ?? ''}
                className={`border-b border-slate-100 px-4 py-3 ${depth ? 'ml-3 border-l-2 border-[#e5ebff] pl-3' : ''}`}
              >
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="shrink-0 text-slate-400">{index + 1}楼</span>
                  <UserAvatar name={reply.authorName} character={reply.authorKind === 'character'} small />
                  <span className="min-w-0 truncate font-medium text-slate-600">{reply.authorName}</span>
                  {reply.authorKind === 'character' && <span className="shrink-0 rounded bg-[#eaf0ff] px-1.5 py-0.5 text-[10px] font-medium text-[#4e6ef2]">角色</span>}
                  {reply.authorKind === 'stranger' && <span className="shrink-0 rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[10px] font-medium text-slate-500">路人</span>}
                  <span className="ml-auto shrink-0 text-slate-400">{formatForumTime(reply.createdAt)}</span>
                </div>
                {target && <div className="mt-1 pl-10 text-[11px] text-slate-400">回复 @{target.authorName}</div>}
                <p className="mt-1 whitespace-pre-wrap break-words pl-10 text-[14px] leading-6 text-slate-700">{reply.text}</p>
                <div className="mt-1 flex justify-end">
                  <button
                    type="button"
                    className="min-h-8 rounded-full px-2.5 text-[12px] text-[#4e6ef2] active:bg-[#f2f5ff]"
                    aria-label={`回复 ${reply.authorName}`}
                    onClick={() => setReplyTarget({parentReplyId: reply.id, targetParticipantId: reply.authorId, name: reply.authorName})}
                  >
                    回复
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      </div>
      <form className="flex shrink-0 flex-wrap items-end gap-2 border-t border-[#eef1f6] bg-white px-4 py-3" onSubmit={submitReply}>
        {replyTarget && (
          <div className="flex w-full items-center justify-between text-[12px] text-slate-600">
            <span>回复 @{replyTarget.name}</span>
            <button type="button" className="min-h-8 px-2 text-[#4e6ef2]" onClick={() => setReplyTarget(null)}>取消指定</button>
          </div>
        )}
        <textarea
          aria-label="回复"
          className="min-h-11 min-w-0 flex-1 resize-none rounded-2xl bg-[#f4f5f8] px-3 py-2 text-sm leading-6 text-slate-800 outline-none focus:ring-1 focus:ring-[#4e6ef2]"
          rows={2}
          value={replyText}
          maxLength={FORUM_REPLY_TEXT_LIMIT}
          onChange={event => setReplyText(event.target.value)}
          placeholder={replyTarget ? `回复 @${replyTarget.name}` : '回复这个帖子…'}
        />
        <button
          type="submit"
          disabled={busy}
          className="min-h-11 shrink-0 rounded-xl bg-[#4e6ef2] px-4 text-sm font-bold text-white transition active:scale-[0.99] disabled:opacity-50"
        >
          {busy ? '发送中…' : '发送'}
        </button>
      </form>
    </>
  );

  const renderHeader = () => (
    <header className="shrink-0 border-b border-[#eef1f6] bg-white">
      <div className="flex items-center gap-2 px-3 py-2">
        <BackButton onClick={goBack} className="min-h-12 min-w-12" aria-label={view === 'list' ? '返回桌面' : '返回帖子列表'} />
        {view === 'list' && (
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[9px] bg-[#4e6ef2] text-[15px] font-black text-white" aria-hidden="true">贴</span>
        )}
        <h1 className="min-w-0 flex-1 truncate text-[18px] font-bold text-slate-900">{viewTitle}</h1>
        {view === 'list' && (
          <>
            <button
              type="button"
              aria-label="AI 生成帖子"
              disabled={!state || busy || aiBusy}
              onClick={openAiMenu}
              className="min-h-9 shrink-0 rounded-full border border-[#dbe4ff] bg-[#f5f8ff] px-3 text-xs font-semibold text-[#4e6ef2] transition active:scale-[0.98] disabled:opacity-50"
            >
              {aiBusy ? 'AI 正在写…' : 'AI 生成'}
            </button>
            <button
              type="button"
              onClick={openComposer}
              className="min-h-10 shrink-0 rounded-full bg-[#4e6ef2] px-3 text-sm font-bold text-white transition active:scale-[0.98]"
            >
              发帖
            </button>
          </>
        )}
      </div>
      {view === 'list' && (
        <div className="px-3 pb-2">
          <div className="flex h-9 items-center gap-2 rounded-full bg-[#f4f5f8] px-3">
            <MagnifyingGlass size={16} className="shrink-0 text-slate-400" />
            <input
              aria-label="搜索帖子"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={currentBoard ? `搜索${currentBoardTitle}` : '搜索帖子'}
              className="min-w-0 flex-1 bg-transparent text-[13px] text-slate-700 outline-none placeholder:text-slate-400"
            />
            {query && (
              <button type="button" aria-label="清空搜索" onClick={() => setQuery('')} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-400">
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden bg-[#f5f6f8] text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
      {renderHeader()}
      {error && <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {view === 'compose' ? renderComposer() : view === 'detail' && selectedPost ? renderDetail(selectedPost) : renderList()}
      {aiMenuOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-end justify-center bg-black/35 p-3"
          role="dialog"
          aria-modal="true"
          aria-label="AI 生成帖子"
          onClick={() => { if (!aiBusy) setAiMenuOpen(false); }}
        >
          <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-4 text-slate-900 shadow-2xl no-scrollbar" onClick={event => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2">
                {aiView !== 'main' && (
                  <button
                    type="button"
                    aria-label="返回 AI 生成菜单"
                    disabled={aiBusy}
                    onClick={() => setAiView('main')}
                    className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 disabled:opacity-50"
                  >
                    ←
                  </button>
                )}
                <div className="min-w-0">
                  <h2 className="text-[17px] font-bold">{aiViewTitle}</h2>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{aiViewSubtitle}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="关闭 AI 生成"
                disabled={aiBusy}
                onClick={() => setAiMenuOpen(false)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            {aiView === 'main' && (
              <>
                <button
                  type="button"
                  aria-label="指定角色发帖"
                  onClick={openCharacterView}
                  className="mt-3 flex w-full items-center justify-between rounded-2xl border border-[#dbe4ff] bg-[#f5f8ff] px-3 py-3 text-left transition-colors active:bg-[#edf2ff]"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-[#3155d9]"><span aria-hidden="true">🎭</span>指定角色发帖</span>
                  <span className="text-[#7a8fda]" aria-hidden="true">›</span>
                </button>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-label="打开自动刷新设置"
                    onClick={() => setAiView('autoRefresh')}
                    className="rounded-2xl bg-slate-50 px-3 py-2.5 text-left transition-colors active:bg-slate-100"
                  >
                    <span className="flex items-center gap-2 text-sm font-medium text-slate-700"><span aria-hidden="true">🔄</span>自动刷新</span>
                    <span className="mt-1 block pl-6 text-[10px] text-slate-400">{autoRefreshEnabled ? '已开启' : '已关闭'}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="打开论坛记忆设置"
                    onClick={() => setAiView('memory')}
                    className="rounded-2xl bg-slate-50 px-3 py-2.5 text-left transition-colors active:bg-slate-100"
                  >
                    <span className="flex items-center gap-2 text-sm font-medium text-slate-700"><span aria-hidden="true">📖</span>论坛记忆</span>
                    <span className="mt-1 block pl-6 text-[10px] text-slate-400">{memoryEnabled ? '已开启' : '已关闭'}</span>
                  </button>
                </div>
                <div className="mt-2 flex items-center justify-between rounded-2xl bg-slate-50 px-3 py-2.5">
                  <span className="text-sm text-slate-700">这次不带记忆</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={withoutMemoryOnce}
                    aria-label="这次不带记忆"
                    disabled={busy || aiBusy || settingsBusy}
                    onClick={() => setWithoutMemoryOnce(value => !value)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${withoutMemoryOnce ? 'bg-[#4e6ef2]' : 'bg-slate-200'}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${withoutMemoryOnce ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </button>
                </div>

                <div className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-slate-400"><span aria-hidden="true">📝</span>生成新帖子</div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-label="AI 随机板块生成"
                    disabled={!state || busy || aiBusy}
                    onClick={() => void generatePasserbyPosts('random')}
                    className="flex min-h-12 items-center gap-2 rounded-2xl border border-[#dbe4ff] bg-[#f5f8ff] px-3 text-left text-sm font-semibold text-[#3155d9] disabled:opacity-50"
                  >
                    <span aria-hidden="true">🎲</span>随机板块
                  </button>
                  {aiBoards.map(board => (
                    <button
                      key={board.id}
                      type="button"
                      aria-label={`AI 生成到${board.name}`}
                      disabled={busy || aiBusy}
                      onClick={() => void generatePasserbyPosts(board.id)}
                      className="flex min-h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 text-left text-sm font-semibold text-slate-700 active:bg-slate-50 disabled:opacity-50"
                    >
                      <span aria-hidden="true">{AI_BOARD_EMOJI[board.id] || '💬'}</span>{board.name}
                    </button>
                  ))}
                </div>

                <div className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-slate-400"><span aria-hidden="true">💬</span>续写旧帖子</div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-label="续写旧帖子随机板块"
                    disabled={!state || busy || aiBusy}
                    onClick={() => void continueOldPost('random')}
                    className="flex min-h-12 items-center gap-2 rounded-2xl border border-[#dbe4ff] bg-[#f5f8ff] px-3 text-left text-sm font-semibold text-[#3155d9] disabled:opacity-50"
                  >
                    <span aria-hidden="true">🎲</span>随机板块
                  </button>
                  {aiBoards.map(board => (
                    <button
                      key={board.id}
                      type="button"
                      aria-label={`续写旧帖子到${board.name}`}
                      disabled={busy || aiBusy}
                      onClick={() => void continueOldPost(board.id)}
                      className="flex min-h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 text-left text-sm font-semibold text-slate-700 active:bg-slate-50 disabled:opacity-50"
                    >
                      <span aria-hidden="true">{AI_BOARD_EMOJI[board.id] || '💬'}</span>{board.name}
                    </button>
                  ))}
                </div>
              </>
            )}

            {aiView === 'character' && (
              <>
                <label className="mt-3 block text-sm font-medium text-slate-700">
                  选择角色
                  <select
                    aria-label="选择发帖角色"
                    value={characterTargetId}
                    onChange={event => setCharacterTargetId(event.target.value)}
                    className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-[#4e6ef2]"
                  >
                    <option value="">选择角色</option>
                    {characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}
                  </select>
                </label>
                {characters.length === 0 && <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-400">还没有角色，先在角色列表创建或导入一个角色。</p>}
                <div className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-slate-400"><span aria-hidden="true">📝</span>发帖板块</div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-label="指定角色随机板块发帖"
                    disabled={!characterTargetId || busy || aiBusy}
                    onClick={() => void generateCharacterPost('random')}
                    className="flex min-h-12 items-center gap-2 rounded-2xl border border-[#dbe4ff] bg-[#f5f8ff] px-3 text-left text-sm font-semibold text-[#3155d9] disabled:opacity-50"
                  >
                    <span aria-hidden="true">🎲</span>随机板块
                  </button>
                  {aiBoards.map(board => (
                    <button
                      key={board.id}
                      type="button"
                      aria-label={`指定角色发帖到${board.name}`}
                      disabled={!characterTargetId || busy || aiBusy}
                      onClick={() => void generateCharacterPost(board.id)}
                      className="flex min-h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 text-left text-sm font-semibold text-slate-700 active:bg-slate-50 disabled:opacity-50"
                    >
                      <span aria-hidden="true">{AI_BOARD_EMOJI[board.id] || '💬'}</span>{board.name}
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-[11px] leading-5 text-slate-400">角色会以自己的身份发一条新帖，并记入该角色的论坛记忆。</p>
              </>
            )}

            {aiView === 'memory' && (
              <>
                <div className="mt-4 flex items-center justify-between rounded-2xl bg-slate-50 px-3 py-3">
                  <div>
                    <div className="text-sm font-medium text-slate-700">启用论坛记忆</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">生成和续写时参考最近的论坛帖子</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={memoryEnabled}
                    aria-label="启用论坛记忆"
                    disabled={settingsBusy || aiBusy}
                    onClick={() => void saveForumSetting({ memoryEnabled: !memoryEnabled })}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${memoryEnabled ? 'bg-[#4e6ef2]' : 'bg-slate-200'}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${memoryEnabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </button>
                </div>
                <div className="mt-3 rounded-2xl border border-slate-100 bg-white p-3">
                  <div className="text-[11px] font-medium text-slate-400">当前会被记住的内容</div>
                  {memoryEnabled ? (
                    <>
                      <div className="mt-1 text-[11px] text-slate-400">{state?.posts.length || 0} 条帖子 · {state?.posts.reduce((sum, post) => sum + post.replies.length, 0) || 0} 条回复</div>
                      <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-[11px] leading-5 text-slate-500 no-scrollbar">{buildForumMemoryContext(700) || '论坛里还没有帖子，暂时没有可记住的内容。'}</pre>
                    </>
                  ) : (
                    <p className="mt-1 text-[11px] leading-5 text-slate-500">论坛记忆已关闭，AI 不会读取历史帖子。</p>
                  )}
                </div>
                <p className="mt-3 text-[11px] leading-5 text-slate-400">关闭后，续写旧帖子时仍会读取你正在续写的那一条旧帖本身，但不再参考其他历史帖子。主菜单里的“这次不带记忆”只对下一次生成生效。</p>
              </>
            )}

            {aiView === 'autoRefresh' && (
              <>
                <div className="mt-4 flex items-center justify-between rounded-2xl bg-slate-50 px-3 py-3">
                  <div>
                    <div className="text-sm font-medium text-slate-700">自动刷新</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">每 30 分钟自动生成 3 条新的路人帖</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoRefreshEnabled}
                    aria-label="自动刷新"
                    disabled={settingsBusy || aiBusy}
                    onClick={() => void saveForumSetting({ autoRefresh: !autoRefreshEnabled })}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${autoRefreshEnabled ? 'bg-[#4e6ef2]' : 'bg-slate-200'}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${autoRefreshEnabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </button>
                </div>
                <button
                  type="button"
                  aria-label="立即自动刷新一批"
                  disabled={!state || busy || aiBusy}
                  onClick={() => void generatePasserbyPosts('random', { count: 3, auto: true })}
                  className="mt-3 min-h-11 w-full rounded-2xl bg-[#4e6ef2] text-sm font-bold text-white transition active:scale-[0.99] disabled:opacity-50"
                >
                  {aiBusy ? 'AI 正在写…' : '立即刷新一批（3 条路人帖）'}
                </button>
                <p className="mt-3 text-[11px] leading-5 text-slate-400">只在论坛页面打开时生效；开启后会调用对话模型并消耗额度。关闭后不再自动发起生成请求。</p>
              </>
            )}

            {aiBusy && <p role="status" className="mt-3 rounded-xl bg-[#f5f8ff] px-3 py-2 text-center text-xs text-[#4e6ef2]">AI 正在写…</p>}
            {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">{error}</p>}
          </div>
        </div>
      )}
      {boardDialogOpen && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/35 p-3" role="dialog" aria-modal="true" aria-label="创建贴吧" onClick={() => setBoardDialogOpen(false)}>
          <form className="w-full max-w-md rounded-3xl bg-white p-4 text-slate-900 shadow-2xl" onSubmit={event => void submitCreateBoard(event)} onClick={event => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-[17px] font-bold">创建贴吧</h2><p className="mt-1 text-xs leading-5 text-slate-400">给贴吧起个名字，并选一位吧主。</p></div>
              <button type="button" aria-label="关闭创建贴吧" onClick={() => setBoardDialogOpen(false)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500"><X size={18} /></button>
            </div>
            <label className="mt-3 block text-sm font-medium text-slate-700">贴吧名称<input value={newBoardName} maxLength={FORUM_BOARD_NAME_LIMIT} onChange={event => setNewBoardName(event.target.value)} placeholder="例如：摄影" className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none placeholder:text-slate-300 focus:border-[#4e6ef2]" /></label>
            <label className="mt-3 block text-sm font-medium text-slate-700">贴吧简介<textarea value={newBoardDescription} maxLength={FORUM_BOARD_DESCRIPTION_LIMIT} onChange={event => setNewBoardDescription(event.target.value)} rows={2} placeholder="这里聊什么？可选" className="mt-1 w-full resize-y rounded-xl border border-slate-200 px-3 py-2 text-sm leading-6 outline-none placeholder:text-slate-300 focus:border-[#4e6ef2]" /></label>
            <label className="mt-3 block text-sm font-medium text-slate-700">吧主
              <select value={newBoardOwnerKind} onChange={event => { const next = event.target.value as ForumBoardOwner['kind']; setNewBoardOwnerKind(next); if (next === 'character' && !newBoardOwnerCharacterId) setNewBoardOwnerCharacterId(characters[0]?.id || ''); }} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#4e6ef2]">
                <option value="user">自己（{authorName}）</option>
                {characters.length > 0 && <option value="character">角色</option>}
                <option value="stranger">随机路人</option>
              </select>
            </label>
            {newBoardOwnerKind === 'character' && <label className="mt-3 block text-sm font-medium text-slate-700">选择吧主角色<select aria-label="选择吧主角色" value={newBoardOwnerCharacterId} onChange={event => setNewBoardOwnerCharacterId(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#4e6ef2]"><option value="">选择角色</option>{characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}</select></label>}
            {newBoardOwnerKind === 'stranger' && <p className="mt-2 rounded-xl bg-[#f5f8ff] px-3 py-2 text-[11px] leading-5 text-slate-500">创建时会随机安排一位路人作为吧主，不会改动角色或玩家资料。</p>}
            {boardError && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">{boardError}</p>}
            <div className="mt-4 flex gap-2"><button type="button" onClick={() => setBoardDialogOpen(false)} className="min-h-11 flex-1 rounded-xl bg-slate-100 text-sm font-medium text-slate-600">取消</button><button type="submit" disabled={boardBusy} className="min-h-11 flex-[2] rounded-xl bg-[#4e6ef2] text-sm font-bold text-white disabled:opacity-50">{boardBusy ? '创建中…' : '创建贴吧'}</button></div>
          </form>
        </div>
      )}
    </main>
  );
};

export default ForumApp;
