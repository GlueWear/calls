::  %calls-invite-1: one ship's %calls asks another onto a call with several
::  people. The line is on the ship that asks, so only its name is sent, with
::  a title that lists who's on the call. Nouns only, so no web page can send
::  one.
::
|_  invite=[name=@t title=@t]
++  grow
  |%
  ++  noun  invite
  --
++  grab
  |%
  ++  noun  ,[name=@t title=@t]
  --
++  grad  %noun
--
