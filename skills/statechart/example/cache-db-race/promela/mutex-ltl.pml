/* mutex-ltl.pml -- LTL properties over Peterson's mutual exclusion.
 *
 * Two ltl properties are declared inline. Spin turns each into a never claim;
 * pan searches for acceptance cycles with -a and -N <name>.
 *
 *   NeverBothCritical holds: no reachable infinite behavior keeps both
 *     workers inside their critical sections.
 *   EventuallyBothCritical fails: no behavior at all can reach a state where
 *     both workers hold the resource, so this claim has a counterexample.
 */

bool want_a = false;
bool want_b = false;
int turn = 1;

bool in_a = false;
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
    exit_a()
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
    exit_b()
  :: visits >= 2 -> break
  od;
  printf("@SC_EVENT|worker-b|done|visits=%d\n", visits)
}

ltl NeverBothCritical { [] !(in_a && in_b) }
ltl EventuallyBothCritical { []<>(in_a && in_b) }
