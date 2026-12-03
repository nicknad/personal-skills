/* sync-deadlock.pml -- a deliberately deadlocking model.
 *
 * Two workers coordinate a hand-off through a rendezvous channel, but one
 * worker sends the message the other never receives, and both end up waiting
 * forever. Spin reports the invalid end state and writes a trail.
 */

chan handoff = [0] of { int };

active proctype Sender()
{
  int value = 7;
  printf("@SC_EVENT|sender|send|value=%d\n", value);
  handoff ! value;
  printf("@SC_EVENT|sender|sent|value=%d\n", value)
}

active proctype Receiver()
{
  int value;
  printf("@SC_EVENT|receiver|wait|expected=3\n");
  /* Expects a 3 that never arrives, so the rendezvous never completes. */
  handoff ? eval(3);
  printf("@SC_EVENT|receiver|received|value=%d\n", value)
}
