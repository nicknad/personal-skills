# Version 2 corpus fidelity (2026-12-03T06:53:25.624Z)

Total: 33. chart-identical: 14, report-diff: 6, unsupported: 4, chart-diff: 9.

| case | outcome | detail |
| --- | --- | --- |
| Counter | chart-identical | chart and report byte-identical |
| CounterAction | chart-identical | chart and report byte-identical |
| CounterDeadlock | report-diff | chart identical; report prose differs |
| CounterFan | chart-identical | chart and report byte-identical |
| CounterGuard | unsupported | invariant Lookup body |
| CounterInitPast | chart-identical | chart and report byte-identical |
| CounterInitPastHolds | chart-identical | chart and report byte-identical |
| CounterInstance | chart-diff | line 2: ours="  s0: 0" golden="  state \"Legend\" as legend {" |
| CounterJump | chart-identical | chart and report byte-identical |
| CounterLoop | chart-diff | line 2: ours="  s0: 0" golden="  state \"Legend\" as legend {" |
| CounterOrder | report-diff | chart identical; report prose differs |
| CounterRules | chart-identical | chart and report byte-identical |
| CounterStart | chart-identical | chart and report byte-identical |
| CounterStop | chart-identical | chart and report byte-identical |
| CounterTie | report-diff | chart identical; report prose differs |
| CounterTieInGraph | chart-diff | line 19: ours="  s3 --> s1: Down" golden="  classDef breaks fill:#ffecee,stroke:#e72e3b,stroke-width:2.5px,color:#cd2834" |
| CounterView | chart-diff | line 3: ours="    lg0: Breaks NotFive or NotOdd or NotThree in some cases" golden="    lg0: Breaks NotFive or NotOdd or NotThree" |
| DieHard | chart-identical | chart and report byte-identical |
| FirstRule | chart-identical | chart and report byte-identical |
| HiddenClock | chart-diff | line 2: ours="  s0: clock=0 x=0" golden="  state \"Legend\" as legend {" |
| Login | report-diff | chart identical; report prose differs |
| LoginGuarded | chart-identical | chart and report byte-identical |
| LoginParallel | chart-identical | chart and report byte-identical |
| MediaPlayer | report-diff | chart identical; report prose differs |
| MediaPlayerFixed | chart-diff | line 26: ours="      s4 --> s6: you turn it up [unless Stopped]" golden="      s5 --> s4: the call ends or you press mute" |
| MediaPlayerProps | chart-diff | line 3: ours="  state \"At the same time\" as all {" golden="  state \"Legend\" as legend {" |
| PickWorker | chart-diff | line 4: ours="  s2: {w2}" golden="  [*] --> s0" |
| Shadow | report-diff | chart identical; report prose differs |
| SpacedNames | chart-diff | line 20: ours="  class s1 bugPath" golden="  class s2 bugPath" |
| TwoPhase | unsupported | record-set constructor [f : S, ...] |
| TwoPhaseFixed | unsupported | record-set constructor [f : S, ...] |
| TypeGuard | unsupported | invariant NeedsTypeOK body |
| UserNoDeadlock | chart-identical | chart and report byte-identical |
