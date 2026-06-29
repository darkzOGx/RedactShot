import assert from 'node:assert/strict';
import { buildTypeGroups, setGroupSelection } from '../src/reviewGroups.js';

const boxes = [
  { id: 'ssn-1', type: 'SSN', selected: true },
  { id: 'email-1', type: 'EMAIL', selected: false },
  { id: 'ssn-2', type: 'SSN', selected: false },
  { id: 'dob-1', type: 'DOB' },
  { id: 'email-2', type: 'EMAIL', selected: true }
];

const groups = buildTypeGroups(boxes);

assert.deepEqual(
  groups.map((group) => ({
    type: group.type,
    total: group.total,
    selected: group.selected
  })),
  [
    { type: 'DOB', total: 1, selected: 1 },
    { type: 'EMAIL', total: 2, selected: 1 },
    { type: 'SSN', total: 2, selected: 1 }
  ],
  'detected items should group by type with selected counts'
);

setGroupSelection(boxes, 'SSN', false);
assert.equal(boxes[0].selected, false, 'group unselect should clear first matching item');
assert.equal(boxes[2].selected, false, 'group unselect should clear every matching item');
assert.equal(boxes[3].selected, undefined, 'group unselect should not alter other types');

setGroupSelection(boxes, 'EMAIL', true);
assert.equal(boxes[1].selected, true, 'group select should select excluded matching items');
assert.equal(boxes[4].selected, true, 'group select should keep selected matching items selected');

console.log('review group tests passed');
