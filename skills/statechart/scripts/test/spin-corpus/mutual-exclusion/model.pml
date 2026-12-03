/* mutual-exclusion.pml -- a passing model.
 *
 * Two workers share a resource through Peterson's mutual exclusion protocol.
 * The property checked is that at most one worker is inside its critical
 * section at any time, on every interleaving Spin explores.
 */

bool want_a = false;
bool want_b = false;
int turn = 1;                /* 1: worker-a has the edge, 2: worker-b */

bool in_a = false;          /* True while worker-a holds the resource. */
bool in_b = false;
int visits = 0;

inline enter_a()
{
  want_a = true;
  turn = 2;
  do
  :: want_b && turn == 2 -> skip
  :: else -> break
  od;
  in_a = true;
  assert(!(in_a && in_b));
  printf("@SC_EVENT|worker-a|enter-critical|visits=%d\n", visits)
}

inline exit_a()
{
  in_a = false;
  want_a = false
}

inline enter_b()
{
  want_b = true;
  turn = 1;
  do
  :: want_a && turn == 1 -> skip
  :: else -> break
  od;
  in_b = true;
  assert(!(in_a && in_b));
  printf("@SC_EVENT|worker-b|enter-critical|visits=%d\n", visits)
}

inline exit_b()
{
  in_b = false;
  want_b = false
}

active proctype WorkerA()
{
  do
  :: visits < 2 ->
    enter_a();
    visits = visits + 1;
    exit_a();
    printf("@SC_EVENT|worker-a|leave-critical|visits=%d\n", visits)
  :: visits >= 2 -> break
  od;
  printf("@SC_EVENT|worker-a|done|visits=%d\n", visits)
}

active proctype WorkerB()
{
  do
  :: visits < 2 ->
    enter_b();
    visits = visits + 1;
    exit_b();
    printf("@SC_EVENT|worker-b|leave-critical|visits=%d\n", visits)
  :: visits >= 2 -> break
  od;
  printf("@SC_EVENT|worker-b|done|visits=%d\n", visits)
}
