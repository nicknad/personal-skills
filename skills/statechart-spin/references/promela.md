# Promela models and the @SC_EVENT convention

Spin verifies a Promela model of your protocol exhaustively: it generates a
model-specific C verifier (`pan`), compiles it, and explores every
interleaving of the modeled processes within the bounds you set. The model is
an abstraction you write; the verdict is about the model, never about code the
model leaves out.

## Running it

```sh
statechart verify --engine spin --model verification/cache-db-race.pml
statechart verify --engine spin --model verification/cache-db-race.pml --max-depth 50000 --memory 2048
```

What the engine does, in order:

1. Copies the model into a scratch folder and runs `spin -a` on it, which
   preprocesses the model with the C compiler's preprocessor and generates
   `pan.c`.
2. Compiles a safety verifier (`-DNOCLAIM`) and, when the model declares
   inline `ltl` properties, an acceptance verifier for them.
3. Runs the safety pass (assertions and invalid end states) and one
   acceptance pass per ltl property (`pan -a -N <name>`).
4. Reads the verdicts from pan's output. pan always exits 0 after a finished
   search, even when it finds a violation, so the verdict never comes from the
   exit code.
5. Preserves the raw verifier output and, on a violation, the trail file, and
   replays the trail with `pan -r <trail> -S` to extract the ordered events.

## What the properties mean

| Property id | Meaning |
| --- | --- |
| `spin-assertions` | No `assert` of the model fails on any explored interleaving. |
| `spin-invalid-end-states` | No execution ends with a process stuck waiting forever. |
| `spin-ltl-<name>` | The inline ltl property `<name>` holds on every behavior. |

A search that stops at the `--max-depth` or `--memory` budget is reported as
inconclusive, never as verified. The model's `printf` statements are disabled
during verification; they print only when the trail is replayed.

## The @SC_EVENT convention

A verify run can name the steps of a counterexample in the operator's words.
Put one `printf` at each step you want named, on one line, in this shape:

```promela
printf("@SC_EVENT|worker-a|read-database|db-version=%d\n", db_version);
```

The line has three fields separated by vertical bars:

```text
@SC_EVENT|<actor>|<action>|<key>=<value>[,<key>=<value>...]
```

Escaping rules, so the extractor can read every line back:

- An actor or action contains no vertical bar and no newline. Write multiword
  fields with dashes, as in `read-database`.
- A value contains no comma and no equals sign, because those separate the
  key-value pairs. Use dashes there too.
- Anything the printf format cannot print in one line cannot be an event.

During a replay the extractor numbers the events in the order pan printed
them and nothing else: an event list is never invented. A model without
markers still gets a full trail and a counterexample; the report then says
the replay printed no events and points here.

## Inline ltl properties

Declare them in the model; `spin -a` embeds each as a never claim and the
engine checks each with an acceptance-cycle search:

```promela
ltl NeverBothCritical { [] !(in_a && in_b) }
```

With a claim active, pan's invalid-end-state check is disabled for that pass
by Spin itself; the safety pass still checks end states separately.

## End states

A process that stops anywhere other than a valid end state is an invalid end
state, which is how Spin reports a deadlock. When a loop is a correct wait,
end it with a guarded `break` or an `end` label. The busy-wait pattern
`do :: !locked -> locked = true; break od` is NOT atomic in Promela: two
processes can pass the guard. Use a channel semaphore instead:

```promela
chan lock = [1] of { int };
active proctype LockInit() { lock ! 0 }
...
lock ? _;      /* acquire: blocks while the token is taken */
...            /* exclusive section */
lock ! 0       /* release */
```
