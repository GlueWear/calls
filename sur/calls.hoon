::  calls: what the %calls agents say to each other, and what one keeps
::
|%
::  sfu, server: a call server, as Trunk's set-sfu and set-ice take it.
::  These are secrets: they go from the broker to one ship's owner, and
::  are never kept in our state, a scry or a fact.
::
+$  sfu     [base=@t group=@t key=@t]
+$  server  [url=@t user=@t cred=@t]
+$  why     ?(%not-enabled %busy %unavailable)
+$  answer  (each [=sfu ice=(list server)] why)
::
::  peer: from one ship's %calls to another's, with mark %calls-peer-1.
::  Never change a shape here: add a new mark, or ships on the old one
::  can't read it.
::
::    %ask    to the broker: may I have a call server? It goes by who
::            asked, so a ship can only ever ask for itself
::    %give   the broker's answer
::    %offer  I'm calling you, and this is how to connect. Trunk sends
::            the same, but only to pages that are loaded: this copy waits
::            in the agent until the person answers
::    %end    that call is over
::
::  Before an offer comes mark %calls-ring-1, with only the call's id: it
::  can take seconds to know how to connect, and theirs should ring now.
::
+$  peer
  $%  [%ask id=@uv]
      [%give id=@uv =answer]
      [%offer id=@t sdp=@t fpr=@t]
      [%end id=@t]
  ==
::
::  call: one going on now. up: when it was answered. offer: how to
::  connect to an incoming one, until it's answered
::
+$  call
  $:  who=ship
      dir=?(%in %out)
      at=@da
      up=(unit @da)
      offer=(unit [sdp=@t fpr=@t])
  ==
::  in, in a recent: the group it was with, if it was
::
::  how: how it ended. %other: another of our devices took it or turned
::  it down, and Trunk doesn't say which
::
+$  how  ?(%talked %missed %declined %unanswered %other)
+$  recent
  $:  id=@t
      who=ship
      dir=?(%in %out)
      at=@da
      =how
      lasted=@dr
      in=(unit [=flag title=@t])
  ==
::  recent-1: before group calls. Kept to read old state
::
+$  recent-1
  $:  id=@t
      who=ship
      dir=?(%in %out)
      at=@da
      =how
      lasted=@dr
  ==
::
::  GROUP CALLS. One happens on a Trunk line, which a ship hosts and which
::  has a name. A line stays open when nobody's on it: it's a call while
::  someone is.
::
+$  flag  [host=ship name=@t]
::  notice: from one ship's %calls to the others in the group, with mark
::  %calls-group-1. Never change a shape here either.
::
::    %on   someone's on this line now, and nobody was
::    %off  the last one left
::
+$  notice  $%([%on =flag] [%off =flag])
::  With several people but no Tlon group, whoever starts a call asks the
::  others with mark %calls-invite-2: the line's name on their own ship, and
::  the ship of everyone on the call. An old %calls doesn't know that mark and
::  refuses it. We still take %calls-invite-1, which old ones send.
::
::  title: the group's. For a call with several people it's their ships, as
::  '~zod, ~bus', which is only between us and our page: Trunk gets a short one
::
::  line: one with a call on it. up: when we joined, while we're on it.
::  was: we've been on it, so needn't be rung. told: the group has been.
::  all: the group, if we've been on it, to tell when it's over
::
+$  line
  $:  title=@t
      who=(set ship)
      at=@da
      up=(unit @da)
      was=?
      told=?
      all=(set ship)
  ==
::
::  VOICEMAIL. What was said stays on the ship of whoever said it. The one
::  it's for keeps only that there is one, and gets the sound each time
::  they play it.
::
+$  sound  [type=?(%mp4 %webm) =octs]
::  voice: from one ship's %calls to another's, with mark %calls-voice-1.
::  Never change a shape here either.
::
::    %left  I've left you one
::    %got   ...and I know
::    %want  I'm playing it: may I have the sound?
::    %here  the sound, or nothing if it's been deleted
::
+$  voice
  $%  [%left id=@t at=@da lasted=@dr]
      [%got id=@t]
      [%want id=@t]
      [%here id=@t sound=(unit sound)]
  ==
::  sent: one we left. got: their ship knows of it
::  left: one for us
::
+$  sent  [id=@t who=ship at=@da lasted=@dr got=? =sound]
+$  left  [id=@t who=ship at=@da lasted=@dr heard=?]
--
