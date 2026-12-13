import type { Level, NodeDef, ZoneDef } from '../data/types';

export const AI_ZONES: ZoneDef[] = [
  { id: 'you', short: 'You', label: 'You', labels: { 2: 'Your device', 3: 'You' }, cat: 'client' },
  { id: 'svc', short: 'AI service', label: 'The AI service', labels: { 2: 'AI application back end (normal code)' }, cat: 'compute' },
  { id: 'mem', short: 'Memory', label: 'Memory stores', cat: 'data' },
  { id: 'know', short: 'Search', label: 'Knowledge search (RAG)', cat: 'edge' },
  { id: 'model', short: 'Model', label: 'Model server · GPUs', cat: 'async' },
  { id: 'ext', short: 'Outside', label: 'Outside systems', cat: 'hardware' },
  // level 3
  { id: 'idz', short: 'Identity', label: 'Identity', cat: 'identity' },
  { id: 'src', short: 'Data', label: 'Your organisation’s data', cat: 'client' },
  { id: 'ing', short: 'Ingestion', label: 'Ingestion pipeline · keeps the index fresh', cat: 'edge' },
  { id: 'iq', short: 'Work IQ', label: 'Work IQ-style intelligence layer', cat: 'identity' },
  { id: 'dl', short: '', parent: 'iq', label: 'Data layer', cat: 'data' },
  { id: 'cl', short: '', parent: 'iq', label: 'Context layer', cat: 'observe' },
  { id: 'sl', short: '', parent: 'iq', label: 'Skills & tools', cat: 'compute' },
  { id: 'agent', short: 'Agents', label: 'Agent platform · tenant’s own model service', cat: 'async' },
];

type X = Partial<NodeDef>;
/** One component of one level. Each level has its own copy so it can sit where that level’s map needs it. */
const nd = (level: Level, id: string, label: string, sub: string, icon: NodeDef['icon'], cat: NodeDef['cat'], col: number, row: number, zone: string, why: string, x: X = {}): NodeDef => ({
  id,
  label,
  sub,
  icon,
  cat,
  col,
  row,
  zone,
  min: level,
  max: level,
  why,
  protocols: [],
  ...x,
});

// ---------------------------------------------------------------- level 1
const L1: NodeDef[] = [
  nd(1, 'user', 'You', 'ask a question', 'user', 'client', 0, 1, 'you', 'The person asking. Everything below exists to turn a typed question into a useful, safe, personal answer.', {
    plain: 'You type a question in your own words. You never see the machinery that follows.',
  }),
  nd(1, 'app', 'Chat app', 'web or phone', 'laptop', 'client', 1.3, 1, 'you', 'The screen you type into. It sends your message to the service over HTTPS and draws the answer as it arrives, token by token.', {
    plain: 'The window you chat in. It sends your words to the AI service and shows the reply as it comes in, word by word.',
    protocols: ['HTTPS', 'Server-sent events'],
  }),
  nd(1, 'orch', 'Back end', 'the orchestrator', 'cog', 'compute', 2.6, 1, 'svc', 'Ordinary program code that sits between the app and the model. The model cannot see your screen, your account, your files or your past chats, so this code gathers everything it needs and builds the prompt.', {
    plain: 'The conductor. It is normal software, not AI. It collects what the model needs to know, asks it, and handles the result.',
    protocols: ['REST', 'JSON'],
    dataIn: 'Your message + who you are',
    dataOut: 'One complete prompt for the model',
  }),
  nd(1, 'safety', 'Safety checks', 'in and out', 'shieldCheck', 'security', 2.6, 0, 'svc', 'Filters that look at the request before it reaches the model and at the answer before it reaches you: harmful content, private data, attempts to trick the model.', {
    plain: 'Checkpoints. One checks your question is allowed, and another checks the answer is safe before you see it.',
    soc: 'Blocked requests and policy hits are logged and reviewed.',
  }),
  nd(1, 'llm', 'The model (LLM)', 'writes the answer', 'brain', 'async', 4.2, 1, 'svc', 'A large language model. Given text, it predicts the next word piece, over and over. It has no memory of you, no live data and no ability to act on its own. Everything it uses must be in the prompt.', {
    plain: 'The “brain”. It reads the prompt and writes a reply one small piece at a time. On its own it remembers nothing about you.',
    protocols: ['HTTPS', 'tokens'],
  }),
  nd(1, 'tools', 'Tools', 'search · maths · apps', 'wrench', 'compute', 4.2, 0, 'svc', 'Things the model can ask the back end to do: run a calculation, look something up, read a calendar. The model requests, the back end executes.', {
    plain: 'Helpers the AI can ask for, like a calculator or the weather. The AI asks, the back end does the job.',
  }),
  nd(1, 'history', 'This chat', 'short-term memory', 'history', 'data', 1.3, 2.2, 'mem', 'The messages of the current conversation, stored by the app. The model remembers nothing between calls, so the full conversation is re-sent every time.', {
    plain: 'The messages so far in this conversation. The AI is shown them again every time, which is how it follows along.',
  }),
  nd(1, 'memory', 'Memory', 'long-term, about you', 'database', 'data', 2.6, 2.2, 'mem', 'A store of facts about you that outlives any single chat: your preferences, your projects, what you have asked before. Looked up before each answer and added to the prompt.', {
    plain: 'A notebook about you that lasts between chats: “is vegetarian”, “likes short answers”. It is how the AI seems to remember you.',
    protocols: ['database', 'vector search'],
  }),
  nd(1, 'search', 'Doc search', 'your documents (RAG)', 'search', 'data', 4.2, 2.2, 'know', 'Finds the passages in your documents that are relevant to the question, so the model can answer from facts instead of guessing (RAG).', {
    plain: 'A search engine over your own documents. It finds the right paragraphs so the AI can use them.',
    protocols: ['vector search'],
  }),
];

// ---------------------------------------------------------------- level 2
const L2: NodeDef[] = [
  nd(2, 'user2', 'You', 'ask a question', 'user', 'client', 0, 0, 'you', 'The person asking. Their identity travels with every request so retrieval and tools can be limited to what they may see.'),
  nd(2, 'app2', 'Chat app', 'streams the reply', 'laptop', 'client', 1, 0, 'you', 'Sends the message with the user’s token and renders the streamed answer as it arrives, including source links.', { protocols: ['HTTPS', 'SSE / WebSocket'] }),
  nd(2, 'gw2', 'API gateway', 'auth · limits', 'door', 'edge', 2, 0, 'svc', 'The front door of the service: validates the sign-in token, applies rate limits and quotas per user, and routes the request. Runaway usage here is a cost problem as well as a security one.', { protocols: ['HTTPS', 'JWT'], security: 'Token validation, per-user and per-tenant rate limits.' }),
  nd(2, 'ig2', 'Input guard', 'safety on the way in', 'shieldCheck', 'security', 3, 0, 'svc', 'Classifiers that check the incoming text for disallowed content, personal data, and jailbreak or injection attempts before any model call is paid for.', { security: 'Blocks or rewrites risky prompts; logs every decision.' }),
  nd(2, 'og2', 'Output guard', 'safety on the way out', 'shieldCheck', 'security', 4, 0, 'svc', 'Checks the model’s answer before the user sees it: harmful content, leaked secrets or personal data, and whether claims are supported by the sources (groundedness).', { security: 'Can redact, block or ask for a regeneration.' }),
  nd(2, 'cache2', 'Cache', 'answers and prompts', 'ram', 'data', 5, 0, 'svc', 'Remembers recent answers and the already-processed start of long prompts, so repeated questions are instant and cheaper. It must be keyed by what the answer depends on, including who is asking.', { protocols: ['Redis'] }),
  nd(2, 'orch2', 'Orchestrator', 'decides what to do', 'cog', 'compute', 2, 1, 'svc', 'The control code. For each request it decides which steps to run: load memory, retrieve documents, call the model, run tools, apply the guards. It owns the loop and the limits.', { protocols: ['REST', 'queues'] }),
  nd(2, 'pb2', 'Prompt builder', 'fits the context window', 'file', 'compute', 3, 1, 'svc', 'Assembles the final prompt: system instructions, relevant memories, retrieved passages, recent conversation, tool results and the question, within the model’s token budget. Choosing what to leave out is half the job.', { dataOut: 'Prompt of up to the model’s context-window size' }),
  nd(2, 'tool2', 'Tool router', 'validates and runs', 'wrench', 'compute', 4, 1, 'svc', 'Receives the model’s structured tool requests, checks the arguments and the user’s permissions, runs the real function and returns the result. The model never executes anything itself.', { security: 'Least privilege per tool. Risky tools need approval.' }),
  nd(2, 'memw2', 'Memory writer', 'after the turn', 'history', 'data', 5, 1, 'svc', 'A background step that reads the finished turn and decides whether anything is worth keeping long-term, then saves it (merging with or replacing existing memories).', { protocols: ['queue', 'LLM'] }),
  nd(2, 'stm2', 'Conversation store', 'short-term memory', 'history', 'data', 0, 2.4, 'mem', 'Holds the messages of this chat. When it grows too large for the context window, older messages are summarised.', { protocols: ['database'] }),
  nd(2, 'ltm2', 'Long-term memory', 'facts about you', 'database', 'data', 1, 2.4, 'mem', 'A vector store of short notes about the user. Each has text, an embedding, a time and an importance score, so the relevant ones can be recalled by meaning and recency.', { protocols: ['vector DB'] }),
  nd(2, 'embed2', 'Embedding model', 'text → vector', 'brain', 'async', 2, 2.4, 'know', 'A small model that turns text into a vector of numbers capturing its meaning. Used for questions, document chunks and memories. The same model must be used on both sides.', { protocols: ['HTTPS'] }),
  nd(2, 'vdb2', 'Vector database', 'meaning search', 'database', 'data', 3, 2.4, 'know', 'Stores chunk vectors and returns the nearest ones to a query vector, quickly, using approximate nearest-neighbour indexes. Filters by metadata such as who may read each chunk.', { protocols: ['ANN (HNSW)'], security: 'Permission filter applied during the search.' }),
  nd(2, 'kw2', 'Keyword search', 'exact words', 'filter', 'edge', 4, 2.4, 'know', 'Classic full-text search (BM25). Finds exact names, codes and phrases that vector search can blur.', { protocols: ['BM25'] }),
  nd(2, 'rerank2', 'Reranker', 'picks the best few', 'layers', 'async', 5, 2.4, 'know', 'Merges the two result lists and rescores each candidate by reading it alongside the question. Only the top few go into the prompt.', { protocols: ['cross-encoder'] }),
  nd(2, 'tok2', 'Tokenizer', 'text ↔ token IDs', 'scissors', 'edge', 2, 3.8, 'model', 'Splits the prompt into tokens from a fixed vocabulary, turns them into IDs, and later turns the generated IDs back into text.'),
  nd(2, 'llm2', 'Transformer (LLM)', 'attention + layers', 'brain', 'async', 3, 3.8, 'model', 'Stacks of attention and feed-forward layers, running on GPUs. For a prompt it computes, for every token, what it should pay attention to, and ends with odds for the next token.', { protocols: ['GPU', 'tensors'] }),
  nd(2, 'kv2', 'KV cache', 'remembers attention', 'ram', 'hardware', 4, 3.8, 'model', 'Keeps the intermediate attention values of every token already processed, so generating each new token only needs new work, not a full recompute. It takes a lot of GPU memory and grows with the prompt.', { protocols: ['GPU memory'] }),
  nd(2, 'samp2', 'Sampler', 'picks the next token', 'zap', 'compute', 5, 3.8, 'model', 'Turns the model’s odds into one chosen token, using temperature and top-p. Low temperature is predictable, higher is more varied. The chosen token is appended and the loop repeats.', { protocols: ['temperature', 'top-p'] }),
  nd(2, 'ext2', 'Outside systems', 'APIs · databases · email', 'cloud', 'hardware', 0, 3.8, 'ext', 'Whatever the tools connect to: a finance system, a calendar, a mail server. Real work happens here, under that system’s own permissions.', { protocols: ['REST', 'MCP'] }),
];

// ---------------------------------------------------------------- level 3
const L3: NodeDef[] = [
  nd(3, 'user3', 'Ana', 'account manager', 'user', 'client', 0, 4.7, 'you', 'An employee asking for help with work. What the assistant may use is decided by who Ana is, not by what she asks.'),
  nd(3, 'app3', 'Copilot / agent UI', 'chat, apps, Teams', 'laptop', 'client', 1.3, 4.7, 'you', 'Where employees meet the assistant: a chat window and inside the work apps. Sends the signed-in identity with every request.', { protocols: ['HTTPS', 'OAuth token'] }),
  nd(3, 'idp3', 'Identity', 'users · groups · tokens', 'key', 'identity', 1.3, 2.8, 'idz', 'The identity service (for example Microsoft Entra ID). It says who Ana is and which groups she is in. Those groups are the basis of every permission check in the system.', { protocols: ['OIDC', 'OAuth 2.0'], security: 'Conditional access, MFA, token lifetimes.' }),
  nd(3, 'mail3', 'Mail & calendar', 'messages · meetings', 'inbox', 'client', 3, 0, 'src', 'Where a lot of the real context of work lives: who said what, who is meeting when.', { protocols: ['Graph API'] }),
  nd(3, 'files3', 'Files & sites', 'SharePoint-style', 'file', 'client', 4, 0, 'src', 'Documents, decks and spreadsheets in team sites. Each file has an access list inherited from its folder or site.', { protocols: ['Graph API', 'change notifications'] }),
  nd(3, 'chat3', 'Chats & meetings', 'transcripts', 'chat', 'client', 5, 0, 'src', 'Team chats and meeting transcripts. Fast-moving, personal and sensitive, so subject to strict rules about who may see what.', { protocols: ['Graph API'] }),
  nd(3, 'crm3', 'Business apps', 'CRM · tickets', 'building', 'hardware', 6, 0, 'src', 'Line-of-business systems such as a CRM or ticketing tool. They have their own data and their own permissions, and often change every minute.', { protocols: ['REST', 'MCP'] }),
  nd(3, 'feed3', 'Change feed', 'created · edited · deleted', 'bell', 'edge', 3, 1.4, 'ing', 'Each source announces changes (webhooks or delta queries): “file X was created”, “file Y was edited”, “file Z was deleted”, “group G changed”. This is what keeps the index fresh without re-reading everything.', { protocols: ['webhooks', 'delta sync'] }),
  nd(3, 'chunk3', 'Extract & chunk', 'text → passages', 'scissors', 'edge', 4, 1.4, 'ing', 'Pulls the text out of the file (including from PDFs and slides), cleans it and splits it into passages, keeping source, section and version as metadata.', { protocols: ['OCR', 'parsers'] }),
  nd(3, 'emb3', 'Embedding model', 'passage → vector', 'brain', 'async', 5, 1.4, 'ing', 'Turns every passage into a vector. Only new or changed passages need embedding. Changing the model later means re-embedding the whole index.', { protocols: ['HTTPS'] }),
  nd(3, 'acl3', 'Permission sync', 'who may read it', 'lock', 'security', 6, 1.4, 'ing', 'Copies each file’s access list onto its passages as metadata (user and group IDs). Permission changes in the source must flow here promptly or the AI will show or hide the wrong things.', { security: 'The most important lag to monitor in the whole system.' }),
  nd(3, 'graph3', 'Work graph', 'people · files · meetings', 'network', 'data', 3, 2.8, 'dl', 'A graph of how work connects: who works with whom, who edited which file, what was discussed in which meeting. It narrows the search to what is relevant to this person.', { protocols: ['Graph API'] }),
  nd(3, 'sidx3', 'Semantic index', 'vectors + keywords + ACLs', 'database', 'data', 4, 2.8, 'dl', 'The search index of passages: text, vector, keyword terms, source, version and access list. Queries combine meaning and keyword search, and are always filtered by the caller’s permissions.', { protocols: ['hybrid search', 'ANN'], security: 'Permission filter applied inside the query.' }),
  nd(3, 'mem3', 'Memory service', 'personal + organisation', 'history', 'identity', 5, 2.8, 'cl', 'Stores what the assistant has learned about each person and team: explicit instructions (“always summary first”) and inferred insights (“works on EMEA renewals”). Kept inside the tenant, visible to and editable by the user.', { protocols: ['vector DB'], security: 'Per-user isolation; user can view, edit and delete.' }),
  nd(3, 'skills3', 'Skills, tools & MCP', 'connectors for live data', 'wrench', 'compute', 6, 2.8, 'sl', 'A registry of what agents may do: company-defined skills and tools, and connectors (often via MCP) that read live data or take actions in other systems on the user’s behalf.', { protocols: ['MCP', 'OAuth on-behalf-of'], security: 'Each tool has its own scopes and may need approval.' }),
  nd(3, 'agent3', 'Agent orchestrator', 'plans · gathers · asks', 'bot', 'async', 3, 4.7, 'agent', 'Plans the request: which data layers to use, which tools to call, how to build the grounded prompt. Treats everything retrieved as data, not instructions, and enforces step limits.', { protocols: ['REST', 'tool calling'] }),
  nd(3, 'guard3', 'Guardrails', 'safety · injection · labels', 'shieldCheck', 'security', 4, 4.7, 'agent', 'Checks inputs and outputs: harmful content, prompt-injection attempts hidden in retrieved text, sensitive labelled data, and whether claims are backed by sources.', { security: 'Fails closed on suspected injection.' }),
  nd(3, 'llm3', 'Model service', 'inside the tenant boundary', 'brain', 'async', 5, 4.7, 'agent', 'A large model hosted so that prompts and answers stay within the organisation’s boundary and are not used to train public models.', { protocols: ['HTTPS'] }),
  nd(3, 'audit3', 'Audit & compliance', 'who asked what', 'book', 'observe', 6, 4.7, 'agent', 'Records each request, what was retrieved, which sources were cited and which tools ran, for security investigation, compliance and eDiscovery.', { protocols: ['SIEM', 'retention policy'], soc: 'Alerts on unusual volume, blocked injections and sensitive-data access.' }),
];

export const AI_NODES: NodeDef[] = [...L1, ...L2, ...L3];
