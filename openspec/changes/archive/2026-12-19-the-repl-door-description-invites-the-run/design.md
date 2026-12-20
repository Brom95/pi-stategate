## Decisions

1. Placement: this is work the stategate checkout owes, not a standing rule of the machine, so it is worked as an
   OpenSpec change in pi-stategate (the place-the-instruction skill's fourth home). No rules text is written.
2. The inviting section stands after the required shape text in TEACHING_LINES of units/stategate/teaching.js.
   The description test's ordering guard (the door is named before the cell's interior) still holds: the first
   occurrence of codemode stays at the head of the description.
3. Red first: a new test in units/stategate/the-repl-door-description-names-the-door-and-its-input.test.mjs asserts
   the inviting section and the kept sentences; it fails before the teaching edit and passes after it.
4. The spec delta adds one scenario to the requirement the session's text carries the repl door's description; the
   requirement's own text stays as it stands.
