/* Promela translated from DieHard.tla by the Version 4 prototype.
 * The input contract stays TLA+: SPEC.tla + its .cfg. Spin is the checker.
 * Translation notes are in the prototype README. */

byte big = 0; /* TLA+ natural, bounded by the spec's guards */
byte small = 0; /* TLA+ natural, bounded by the spec's guards */

active proctype Model() {
  int old_big = 0;
  int old_small = 0;
  do
  :: true -> atomic { /* FillSmall */
    old_big = big; /* the state the step started from */
    old_small = small; /* the state the step started from */
    small = 3;
    big = old_big;
    /* UNCHANGED variables: no statement, they keep their values */
  }
  :: true -> atomic { /* FillBig */
    old_big = big; /* the state the step started from */
    old_small = small; /* the state the step started from */
    big = 5;
    small = old_small;
    /* UNCHANGED variables: no statement, they keep their values */
  }
  :: true -> atomic { /* EmptySmall */
    old_big = big; /* the state the step started from */
    old_small = small; /* the state the step started from */
    small = 0;
    big = old_big;
    /* UNCHANGED variables: no statement, they keep their values */
  }
  :: true -> atomic { /* EmptyBig */
    old_big = big; /* the state the step started from */
    old_small = small; /* the state the step started from */
    big = 0;
    small = old_small;
    /* UNCHANGED variables: no statement, they keep their values */
  }
  :: true -> atomic { /* SmallToBig */
    old_big = big; /* the state the step started from */
    old_small = small; /* the state the step started from */
    if
    :: (((old_big + old_small) < 5)) -> big = (old_big + old_small);
    :: else -> big = 5;
    fi
    small = (old_small - (big - old_big));
    /* UNCHANGED variables: no statement, they keep their values */
  }
  :: true -> atomic { /* BigToSmall */
    old_big = big; /* the state the step started from */
    old_small = small; /* the state the step started from */
    if
    :: (((old_big + old_small) < 3)) -> small = (old_big + old_small);
    :: else -> small = 3;
    fi
    big = (old_big - (small - old_small));
    /* UNCHANGED variables: no statement, they keep their values */
  }
  :: break /* TLA+ stuttering: the spec allows the state to stand */
  od
}

#define TypeOK (((0 <= small && small <= 3) && (0 <= big && big <= 5)))
ltl TypeOK_safety { [] TypeOK }
#define NotSolved ((big != 4))
ltl NotSolved_safety { [] NotSolved }
