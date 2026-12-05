// Exercise actual list props/hooks. Native layout and touch still require device QA.
const assert = require('node:assert/strict');
let cursor = 0;
const slots = [], effects = [];
const same = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
const slot = initial => { const index = cursor++; return slots[index] ?? (slots[index] = initial()); };
const react = {
  useMemo(fn, deps) { const s = slot(() => ({})); if (!same(s.deps, deps)) { s.value = fn(); s.deps = deps; } return s.value; },
  useCallback(fn, deps) { return react.useMemo(() => fn, deps); },
  useRef(value) { return slot(() => ({ current: value })); },
  useEffect(fn, deps) { const s = slot(() => ({})); if (!same(s.deps, deps)) { s.deps = deps; effects.push(fn); } },
};
const jsx = (type, props) => ({ type, props });
const load = require('./load-project-ts.cjs')({ react, 'react-native': { FlatList: 'FlatList', View: 'View' }, 'react/jsx-runtime': { jsx, jsxs: jsx } });
const { ChatMessageList } = load('src/components/ChatMessageList.tsx');
const messages = Array.from({ length: 200 }, (_, i) => ({ id: String(i), role: i % 2 ? 'assistant' : 'user', text: `message ${i}` }));
const renderMessage = message => jsx('row', message);
let scrolls = 0, node;
function render(data, extraProps = {}) {
  cursor = 0;
  node = ChatMessageList({ messages: data, renderMessage, maxHeight: 120, ...extraProps });
  node.props.ref.current = { scrollToOffset: () => scrolls++ };
  effects.splice(0).forEach(fn => fn());
}
render(messages);
assert.equal(node.type, 'FlatList'); assert.equal(node.props.inverted, true);
assert.equal(node.props.data.length, 200); assert.equal(node.props.data[0].id, '199');
assert.equal(messages[0].id, '0', 'list ordering must not mutate persisted history');
assert(node.props.initialNumToRender < 200 && node.props.windowSize === 5);
assert.equal(node.props.overScrollMode, 'never');
node.props.onScroll({ nativeEvent: { contentOffset: { y: 400 } } });
const before = scrolls;
render([...messages, { id: '200', role: 'assistant', text: 'new reply' }]);
node.props.onContentSizeChange(); assert.equal(scrolls, before, 'incoming replies must not pull a history reader to the bottom');
render([...messages, { id: '201', role: 'user', text: 'my next question' }]);
assert(scrolls > before, 'sending a user message returns to the newest message');
node.props.onScroll({ nativeEvent: { contentOffset: { y: 400 } } });
const beforeLocalReply = scrolls;
render([
  ...messages,
  { id: '202', role: 'user', text: 'my next question' },
  { id: '203', role: 'assistant', text: 'an immediate local reply' },
], { fill: true, maxHeight: undefined });
assert(scrolls > beforeLocalReply, 'sending follows the newest user message even when the local reply renders in the same update');
assert.equal(node.props.style[0].flexGrow, 1, 'the half-sheet chat history occupies the available space');
assert.equal(node.props.style[0].flexBasis, 0);
const item = node.props.renderItem({ item: messages[0] });
assert.equal(item.props.children.props.id, '0', 'visible rows receive the correct message');
assert.equal(item.props.style.marginBottom, 8, 'default item gap stays 8px');
assert.equal(node.props.keyExtractor(messages[12]), '12');

// Custom compact styling props for floating pet dialog
const emptyNode = jsx('empty', {});
render([], { itemGap: 10, contentContainerStyle: { paddingHorizontal: 10 }, emptyComponent: emptyNode });
const customItem = node.props.renderItem({ item: messages[0] });
assert.equal(customItem.props.style.marginBottom, 10, 'custom itemGap propagates cleanly');
assert.equal(node.props.ListEmptyComponent, emptyNode, 'emptyComponent forwards to FlatList');
console.log('PASS: actual compact list virtualizes 200 messages, preserves IDs/order, keeps history position, follows new user messages, and supports compact gap/empty props');
