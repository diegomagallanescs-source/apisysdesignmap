import { st, type LevelDef } from '../data/types';

const plain = [
  st('user', 'You type a question', 'You ask a plain question and press Enter. Nothing about it needs your documents or any outside tool, so this is the simplest possible journey.', { packet: '“Explain photosynthesis simply”', zoom: 1 }),
  st('app', 'The chat app sends it', 'The app packages your message with your sign-in and sends it over HTTPS to the AI service. It also opens a stream, ready to show the answer the moment the first word is ready.', { packet: 'POST /chat', facts: [['What is sent', 'your message + a login token'], ['What comes back', 'a stream of words']] }),
  st('orch', 'The back end takes charge', 'The model cannot see your screen, your account or your past chats. So a normal program, the orchestrator, gathers everything the model should know and writes one big piece of text for it: the prompt.', { packet: 'building the prompt…', callout: 'The AI is a component. The product around it is ordinary software.' }),
  st('history', 'It loads this conversation so far', 'The model remembers nothing between calls. The only reason it can follow a conversation is that the back end sends the whole chat again each time.', { packet: 'chat so far', tone: 'async', more: 'This is “short-term memory”. It is just the transcript. A brand-new chat starts empty.' }),
  st('memory', 'It looks up what it remembers about you', 'Before answering, the back end checks the long-term memory for facts that matter here: “prefers plain language”, “is a high-school student”. They are quietly added to the prompt.', { packet: 'memories: plain language', tone: 'async', more: 'This is the second kind of memory. It is saved separately from any chat, so it survives new chats.' }),
  st('safety', 'Safety check on the way in', 'The assembled request is checked against policy: is this allowed, is there private data that should not leave, is anyone trying to trick the model into ignoring its rules? This one is fine.', { packet: 'allowed ✓', tone: 'auth' }),
  st('llm', 'The model writes the answer, piece by piece', 'The model reads the whole prompt and predicts the next word piece, then the next, then the next. A few hundred repeats later you have a full answer. Nothing is looked up. It is generated from patterns learned in training.', {
    packet: 'prompt: rules + memory + chat + question',
    tone: 'async',
    metrics: [
      { label: 'Prompt', value: '≈ 1,200 tokens' },
      { label: 'Answer', value: '≈ 250 tokens' },
      { label: 'Speed', value: '≈ 40 tokens/s' },
    ],
  }),
  st('safety', 'Safety check on the way out', 'Before you see anything, the answer is checked too: is it harmful, does it leak anything it should not? This is a separate protection from the model’s own training.', { packet: 'safe ✓', tone: 'res' }),
  st('orch', 'Afterwards, the back end tidies up', 'The exchange is saved to the chat history. In the background, a small step also asks whether anything in this conversation is worth keeping in long-term memory (“is studying biology”).', { packet: 'save turn · maybe remember', tone: 'async' }),
  st('app', 'The answer streams to your screen', 'Words appear as they are generated, so you start reading before the model has finished writing.', { packet: 'Photosynthesis is how plants…', tone: 'res' }),
  st('user', 'You read it', 'End to end this took a couple of seconds. Notice what the model alone did not do: it did not know who you are, did not remember the chat, and did not check anything. The system around it supplied all of that.', { packet: 'Done', tone: 'res' }),
];

const docs = [
  st('user', 'You ask about your own documents', 'This question cannot be answered from general knowledge. Only your company’s HR policy knows the answer.', { packet: '“How many sick days do I get?”', zoom: 1 }),
  st('app', 'The chat app sends it', 'Same as before: your message and your sign-in go to the AI service.', { packet: 'POST /chat' }),
  st('orch', 'The back end spots that it needs facts', 'If the model answered from memory alone it would guess, and a confident wrong number is worse than none. So the back end first fetches the real passages, then asks the model.', { packet: 'needs the HR policy', callout: 'This pattern is called RAG: retrieval-augmented generation.' }),
  st('search', 'Search your documents by meaning', 'Your question is turned into a vector, a list of numbers that captures its meaning, and compared with the vectors of every paragraph in your documents. The closest ones come back, but only from documents you are allowed to read.', {
    packet: 'top passages: Sick leave §4.2',
    tone: 'async',
    facts: [['Matched', 'HR policy · “Sick leave” · 92% similar'], ['Also found', 'Annual leave (74%), Parental leave (61%)'], ['Filtered out', 'documents you cannot open']],
    more: 'Matching by meaning is why “sick days” finds “paid absence due to illness”, even though they share no words.',
  }),
  st('llm', 'The model answers using those passages', 'The prompt now says “answer using only these passages, and say which one you used”. The model reads the real text and writes an answer based on it, rather than recalling from training.', { packet: 'passages + question', tone: 'async' }),
  st('safety', 'Checks the answer is grounded', 'The output check compares the answer with the sources: is every claim supported? Is anything confidential being exposed?', { packet: 'supported ✓', tone: 'res' }),
  st('app', 'The answer arrives with sources', 'You get “You have 10 paid sick days a year [1]”, with a link to the policy paragraph it came from.', { packet: '10 days [1]', tone: 'res' }),
  st('user', 'You can verify it', 'Because the answer points at its source, you can click through and check. The model’s weights did not change. If HR updates the policy tomorrow, the next answer changes with it, with no retraining.', { packet: 'Click [1] to verify', tone: 'res', callout: 'Knowledge lives in the search index, not in the model.' }),
];

const tool = [
  st('user', 'You ask for something a model cannot do alone', 'This needs exact arithmetic and live weather data. A language model is bad at one and has no access to the other.', { packet: '“What is 18% of £2,430, and will it rain in Paris tomorrow?”', zoom: 1 }),
  st('app', 'The chat app sends it', 'The usual path to the back end.', { packet: 'POST /chat' }),
  st('orch', 'The back end tells the model what tools exist', 'Along with your question, the prompt includes a short menu: “calculator(expression)”, “get_weather(city, date)”. The model can ask for them but cannot run anything itself.', { packet: 'question + tool menu' }),
  st('llm', 'The model asks for tools instead of answering', 'It does not write the answer yet. It writes a structured request: {"tool":"calculator","expression":"2430*0.18"} and {"tool":"get_weather","city":"Paris"}. This is the whole trick behind “agents”.', {
    packet: '{ "tool": "calculator", … }',
    tone: 'async',
    callout: 'The model decides what to ask for. It never runs anything.',
  }),
  st('tools', 'The back end runs the tools', 'It checks each request is allowed and valid, calls the real calculator and weather service, and collects the results: 437.40 and “80% chance of rain, 14°C”.', { packet: '437.40 · rain 80%', tone: 'async', more: 'This is also the safety point: you decide which tools exist, what each may do, and whether a person must approve risky ones.' }),
  st('llm', 'The model writes the final answer', 'The results are added to the prompt as new messages, and the model is called again. Now it has real numbers and real data, so it can write a trustworthy answer.', { packet: 'results + question', tone: 'async' }),
  st('safety', 'Output check', 'The answer is checked before it leaves.', { packet: 'safe ✓', tone: 'res' }),
  st('app', 'The answer streams to you', '“18% of £2,430 is £437.40. Yes, take an umbrella: 80% chance of rain in Paris tomorrow.”', { packet: 'It will rain…', tone: 'res' }),
  st('user', 'Two calls to the model, one answer', 'The model was called twice: once to decide, once to write. A more complex task (an agent) is the same loop repeated many times, with the model deciding the next tool each round.', { packet: 'Done', tone: 'res' }),
];

const remember = [
  st('user', 'Monday: you mention a preference', 'In an ordinary chat you say something about yourself that is worth remembering later.', { packet: '“I’m vegetarian, and keep answers short.”', zoom: 1 }),
  st('app', 'The chat app sends it', 'Like any message.', { packet: 'POST /chat' }),
  st('orch', 'The back end answers, then thinks about memory', 'The answer to this chat is produced as normal. Afterwards a separate step reads the exchange and asks: did the user reveal a lasting fact or preference?', { packet: 'answer + “anything to remember?”', callout: 'The model itself is not learning. A separate step is writing notes about you.' }),
  st('memory', 'A new memory is saved', 'Two short notes are written to the long-term memory, with the date: “Is vegetarian” and “Prefers short answers”. They are stored as text plus a vector, so they can be found later by meaning.', {
    packet: 'save: “is vegetarian”',
    tone: 'async',
    facts: [['Note 1', 'Is vegetarian · Mon · explicit'], ['Note 2', 'Prefers short answers · Mon · explicit']],
    more: 'Saved memories are data you could view, edit and delete. Some products also build an automatic summary of you from many chats.',
  }),
  st('user', 'Friday: a brand-new chat', 'Days later you open a fresh conversation. The model has never met you.', { packet: '“Plan a dinner for four.”', jump: true }),
  st('app', 'The chat app sends it', 'Nothing in this message mentions diets or length.', { packet: 'POST /chat' }),
  st('history', 'The new chat is empty', 'The conversation store has nothing, because this is a new chat. Short-term memory cannot help here. Only the separately stored long-term memory can.', { packet: 'empty chat', tone: 'async' }),
  st('memory', 'The back end recalls what matters', 'It searches your notes for anything relevant to “dinner for four” and finds “Is vegetarian”. “Prefers short answers” is relevant to every reply, so that comes too. Other unrelated notes are left out.', {
    packet: 'recalled: vegetarian, short',
    tone: 'async',
    callout: 'Only the relevant memories are added to the prompt, because the context window is limited.',
  }),
  st('llm', 'The model answers with them in front of it', 'The prompt now contains the notes, so the model writes a short vegetarian menu without being asked. To you, it “remembered”. In reality, it was reminded.', { packet: 'memories + question', tone: 'async' }),
  st('app', 'A personal answer streams back', '“Try a mushroom risotto, a lemon-herb salad and roasted veg.”', { packet: 'Mushroom risotto…', tone: 'res' }),
  st('user', 'It feels like it knows you', 'You can open the memory page and see the notes, fix a wrong one or delete everything. That control is part of doing memory responsibly.', { packet: 'Done', tone: 'res', callout: 'Memory = notes saved outside the model and added back to the prompt.' }),
];

export const AI_LEVEL_1: LevelDef = {
  level: 1,
  name: 'The Journey of a Question',
  question: 'What happens between pressing Enter and reading the answer?',
  intro: 'Follow one question through a chat assistant like ChatGPT or Copilot. You will see that the “AI” is only one box in a larger system, and that memory, documents and tools are all supplied by the software around it.',
  topics: ['The back end and the prompt', 'The model and the next word', 'Safety checks', 'Searching your documents (RAG)', 'Tools', 'How it remembers you'],
  scenarios: [
    { id: 'plain', name: '1 · Ask a simple question', blurb: 'A plain question with no documents or tools. See what the system does around the model, including the two kinds of memory.', steps: plain },
    { id: 'docs', name: '2 · Ask about your own documents (RAG)', blurb: 'A question only your company’s documents can answer. The system finds the right paragraphs first, then the model writes from them.', steps: docs },
    { id: 'tool', name: '3 · Ask for something that needs a tool', blurb: 'Maths and live weather. The model asks for tools, the back end runs them, and the model writes the final answer.', steps: tool },
    { id: 'remember', name: '4 · It remembers you across chats', blurb: 'Tell it a preference on Monday and see it appear in a brand-new chat on Friday.', steps: remember },
  ],
};
