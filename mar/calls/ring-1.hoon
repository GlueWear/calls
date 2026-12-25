::  %calls-ring-1: one ship's %calls tells another's that it's calling, with
::  the call's id. How to connect follows. Nouns only, so no web page can
::  send one.
::
|_  id=@t
++  grow
  |%
  ++  noun  id
  --
++  grab
  |%
  ++  noun  @t
  --
++  grad  %noun
--
