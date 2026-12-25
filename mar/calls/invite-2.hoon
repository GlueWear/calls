::  %calls-invite-2: one ship's %calls asks another onto a call with several
::  people, or tells one who's been asked that there are more. The line is on
::  the ship that sends this, so only its name is sent.
::
::    on    everyone who's been asked, and the sender
::    ring  whether this asks. If not, it's only news
::
::  %calls-invite-1 had the ships in the line's title, which Trunk keeps to 256
::  bytes. Nouns only, so no web page can send one.
::
|_  invite=[name=@t on=(list ship) ring=?]
++  grow
  |%
  ++  noun  invite
  --
++  grab
  |%
  ++  noun  ,[name=@t on=(list ship) ring=?]
  --
++  grad  %noun
--
