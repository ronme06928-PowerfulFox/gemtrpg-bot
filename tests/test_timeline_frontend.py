from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[1]


def test_action_order_displays_slot_selection_and_per_entry_completion():
    script = """
import assert from 'node:assert/strict';

function element() {
  return {
    id: 'visual-timeline-list',
    style: {},
    children: [],
    set innerHTML(html) { this.html = html; this.children = []; },
    appendChild(child) { this.children.push(child); },
    addEventListener() {},
  };
}
const container = element();
globalThis.window = {};
globalThis.document = { getElementById: () => container, createElement: element };
const { timeline } = await import('./static/js/battle/components/Timeline.js');
timeline.initialize();

const characters = [{ id: 'a', name: 'Ally', type: 'ally', hp: 10 }];
const slots = {
  first: { slot_id: 'first', actor_id: 'a', initiative: 7 },
  second: { slot_id: 'second', actor_id: 'a', initiative: 3 },
};
for (const phase of ['select', 'resolve_single', 'round_end']) {
  const selectedSlotId = phase === 'select' ? 'second' : null;
  timeline.render({ phase, characters, timeline: ['first', 'second'], slots, selectedSlotId });
  const [first, second] = container.children;
  assert.match(first.html, /SPD:7/);
  assert.match(second.html, /SPD:3/);
  assert.equal(first.style.background, '#fff');
  assert.equal(second.style.background, selectedSlotId ? '#e8f4ff' : '#fff');
}

timeline.render({ characters, timeline: [
  { id: 'first', char_id: 'a', speed: 7, acted: true },
  { id: 'second', char_id: 'a', speed: 3, acted: false },
] });
assert.equal(container.children[0].style.textDecoration, 'line-through');
assert.equal(container.children[1].style.textDecoration, undefined);
"""
    result = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr
