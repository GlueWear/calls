::  calls: voice, video and screen sharing with anyone on Urbit
::
::    The page, under /web, does the calling. It talks to %trunk as the
::    owner, as Talon does. This agent is what's there when the page isn't:
::
::    - It knows who's calling, holds how to connect until the person
::      answers, and keeps recent calls.
::    - It tells %starscape what's going on, as active notifications.
::    - It gets this ship a call server from the broker, once.
::    - On the broker alone, it hands those out.
::
::    HOW IT HEARS ABOUT A CALL. From whichever of these comes first; a call
::    has one id everywhere, so hearing twice changes nothing.
::
::    1. %trunk's call events, on +feed. Trunk doesn't send these to agents
::       yet (github.com/gwbtc/trunk/issues/25). It takes the subscription
::       today and says nothing on it.
::    2. The caller's own %calls, which says so at once, and then sends a
::       copy of its offer.
::    3. Our page, if it's loaded, passing on what Trunk told it.
::
::    NOTHING HERE RUNS ON A TIMER. No heartbeats and no polling: it all
::    happens because a person or another ship did something.
::
/-  calls
/+  default-agent, server
|%
+$  card  card:agent:gall
+$  versioned-state  $%(state-0 state-1 state-2 state-3)
::  live: calls going on now, by id
::  unseen: the ones missed since the person last looked at their recents
::  lines: group calls going on now, whether we're on them or not
::  sent, inbox: voicemail we've left, and voicemail for us
::  wants: the pages waiting to play one, as Eyre request ids
::  busy: pokes to a ship that it hasn't answered yet. One that's offline or
::    hasn't got %calls never does, so we stop at a few rather than pile up
::  fed: whether Trunk has ever told us of a call itself, on +feed
::  ask: our request to the broker, until it answers
::  waiting: the pages waiting for that answer, as Eyre request ids
::
::  Only the broker uses these:
::  key: opens the gateway. Never leaves this state but in the request to it
::  asks: requests the gateway hasn't answered, one for each ship
::
+$  state-3
  $:  %3
      live=(map @t call:calls)
      recents=(list recent:calls)
      unseen=(set @t)
      lines=(map flag:calls line:calls)
      sent=(list sent:calls)
      inbox=(list left:calls)
      wants=(map [ship @t] (set @ta))
      busy=(map ship @ud)
      fed=?
      ask=(unit [id=@uv at=@da])
      waiting=(set @ta)
      key=@t
      asks=(map ship [id=@uv at=@da])
  ==
::
::  state-2: before voicemail
::
+$  state-2
  $:  %2
      live=(map @t call:calls)
      recents=(list recent:calls)
      unseen=(set @t)
      lines=(map flag:calls line:calls)
      busy=(map ship @ud)
      fed=?
      ask=(unit [id=@uv at=@da])
      waiting=(set @ta)
      key=@t
      asks=(map ship [id=@uv at=@da])
  ==
::
::  state-1: before group calls. state-0: before .unseen
::
+$  state-1
  $:  %1
      live=(map @t call:calls)
      recents=(list recent-1:calls)
      unseen=(set @t)
      busy=(map ship @ud)
      fed=?
      ask=(unit [id=@uv at=@da])
      waiting=(set @ta)
      key=@t
      asks=(map ship [id=@uv at=@da])
  ==
+$  state-0
  $:  %0
      live=(map @t call:calls)
      recents=(list recent-1:calls)
      busy=(map ship @ud)
      fed=?
      ask=(unit [id=@uv at=@da])
      waiting=(set @ta)
      key=@t
      asks=(map ship [id=@uv at=@da])
  ==
::
++  broker       ~nolset
++  gateway      'http://127.0.0.1:8901/v1/provision'
++  feed         /app/calls/calls
++  recents-cap  200
++  id-cap       64
++  sdp-cap      65.536
++  live-cap     16
++  asks-cap     32
::  the most of a Tlon group told of a call by us. It's as many as Trunk
::  takes when a member opens the group's line on its host
::
++  spread-cap   256
::  the most a list of who's on a call may take, in bytes. That's thousands
::  of ships. It's there so that a stranger can't fill this one up
::
++  title-cap    131.072
::  what Trunk is told a call with several people is called. The page sends it
::
++  plain-title  'Group call'
::  the most a ship can leave unanswered and still be sent a ring. How to
::  connect goes one past that, and that it's over two, so whatever rang is
::  taken back. More than one, as calling again at once is ordinary
::
++  ring-cap     3
::  the most voicemail we keep, each way, and the biggest one: about five
::  seconds is a tenth of this
::
++  voice-cap    200
++  sound-cap    262.144
--
::
::  no +dbug here: it prints the state, and the broker's has a key in it
::
=|  state-3
=*  state  -
^-  agent:gall
=<
|_  =bowl:gall
+*  this  .
    def   ~(. (default-agent this %|) bowl)
    hc    ~(. +> bowl)
::
++  on-init
  ^-  (quip card _this)
  [~[bind:hc listen:hc] this(fed |)]
::
++  on-save  !>(state)
++  on-load
  |=  ole=vase
  ^-  (quip card _this)
  =/  was  !<(versioned-state ole)
  =/  new
    |=  r=recent-1:calls
    ^-  recent:calls
    [id.r who.r dir.r at.r how.r lasted.r ~]
  =/  old=state-3
    ?-  -.was
      %3  was
      %2  [%3 live.was recents.was unseen.was lines.was ~ ~ ~ |5.was]
      %1  [%3 live.was (turn recents.was new) unseen.was ~ ~ ~ ~ |4.was]
      %0  [%3 live.was (turn recents.was new) ~ ~ ~ ~ ~ |3.was]
    ==
  ::  a page waiting for an answer doesn't outlast a reload
  ::
  :_  this(state old(waiting ~, wants ~))
  ?:  listening:hc  ~[bind:hc]
  ~[bind:hc listen:hc]
::
++  on-poke
  |=  [=mark =vase]
  ^-  (quip card _this)
  ?+    mark  (on-poke:def mark vase)
      %json
    ?>  =(our src):bowl
    =^  cards  state  (told:hc !<(json vase))
    [cards this]
  ::
      %calls-peer-1
    =^  cards  state  (heard-peer:hc !<(peer:calls vase))
    [cards this]
  ::
      %calls-ring-1
    =/  id  !<(@t vase)
    ?.  (may-ring:hc src.bowl)  `this
    =^  cards  state  (ring:hc src.bowl id ~)
    [cards this]
  ::
      %calls-invite-1
    =+  !<([name=@t title=@t] vase)
    =^  cards  state  (invited:hc name title &)
    [cards this]
  ::
      %calls-invite-2
    =+  !<([name=@t on=(list ship) ring=?] vase)
    =^  cards  state  (invited:hc name (listing:hc on) ring)
    [cards this]
  ::
      %calls-group-1
    =^  cards  state  (heard-group:hc !<(notice:calls vase))
    [cards this]
  ::
      %calls-voice-1
    =^  cards  state  (heard-voice:hc !<(voice:calls vase))
    [cards this]
  ::
      %calls-key
    ?>  =(our src):bowl
    ?>  =(our.bowl broker)
    =/  new  !<(@t vase)
    ?>  &(=(64 (met 3 new)) (levy (trip new) hex:hc))
    [~ this(key new)]
  ::
      %handle-http-request
    =+  !<([eyre-id=@ta =inbound-request:eyre] vase)
    =^  cards  state  (respond:hc eyre-id inbound-request)
    [cards this]
  ==
::
++  on-watch
  |=  =path
  ^-  (quip card _this)
  ?+    path  (on-watch:def path)
      [%http-response *]  `this
  ::
      [%ui ~]
    ?>  =(our src):bowl
    =^  gone  state  prune:hc
    =^  shut  state  tidy:hc
    :_  this
    %+  weld  (weld gone shut)
    =/  first=(list card)
      :~  [%give %fact ~ %json !>(show-live:hc)]
          [%give %fact ~ %json !>(show-recents:hc)]
          [%give %fact ~ %json !>(show-lines:hc)]
          [%give %fact ~ %json !>(show-voices:hc)]
      ==
    ?:(listening:hc first [listen:hc first])
  ==
::
::  a page gave up waiting, for the broker or for a voicemail to play
::
++  on-leave
  |=  =path
  ^-  (quip card _this)
  ?.  ?=([%http-response @ ~] path)  `this
  =/  left=(map [ship @t] (set @ta))
    %-  ~(gas by *(map [ship @t] (set @ta)))
    %+  murn  ~(tap by wants)
    |=  [k=[ship @t] v=(set @ta)]
    =.  v  (~(del in v) i.t.path)
    ?:(=(~ v) ~ `[k v])
  `this(waiting (~(del in waiting) i.t.path), wants left)
::
++  on-peek
  |=  =path
  ^-  (unit (unit cage))
  ?+  path  (on-peek:def path)
    [%x %recents ~]  ``json+!>(show-recents:hc)
  ==
::
++  on-agent
  |=  [=wire =sign:agent:gall]
  ^-  (quip card _this)
  ?+    wire  (on-agent:def wire sign)
      [%feed ~]
    ?+    -.sign  `this
        %kick  [~[listen:hc] this]
    ::
        %fact
      ?.  =(%json p.cage.sign)  `this
      =^  cards  state  (hear:hc !<(json q.cage.sign))
      [cards this(fed &)]
    ==
  ::
      [%peer @ ~]
    ?.  ?=(%poke-ack -.sign)  `this
    =/  who  (slav %p i.t.wire)
    =/  left  (~(gut by busy) who 0)
    =.  busy
      ?:  (lte left 1)  (~(del by busy) who)
      (~(put by busy) who (dec left))
    ::  a broker that won't take the question isn't going to answer it
    ::
    ?.  &(?=(^ p.sign) =(who broker) !=(~ ask))  `this
    =^  cards  state  (answered:hc [%| %unavailable])
    [cards this]
  ::
      [?(%starscape %hark) ~]  `this
  ==
::
++  on-arvo
  |=  [=wire =sign-arvo]
  ^-  (quip card _this)
  ?+    wire  (on-arvo:def wire sign-arvo)
      [%eyre %connect ~]
    ?.  ?=([%eyre %bound *] sign-arvo)  (on-arvo:def wire sign-arvo)
    ~?  !accepted.sign-arvo  [dap.bowl %could-not-serve binding.sign-arvo]
    `this
  ::
      [%gate @ ~]
    ?.  ?=([%iris %http-response *] sign-arvo)  `this
    =/  res  client-response.sign-arvo
    ?:  ?=(%progress -.res)  `this
    =^  cards  state  (from-gateway:hc (slav %p i.t.wire) res)
    [cards this]
  ==
::
++  on-fail   on-fail:def
--
::
|_  =bowl:gall
++  bind
  ^-  card
  [%pass /eyre/connect %arvo %e %connect [~ /apps/calls] dap.bowl]
::
::  +listen: ask Trunk for its call events. If Trunk isn't installed, Gall
::  holds this until it is.
::
++  listen
  ^-  card
  [%pass /feed %agent [our.bowl %trunk] %watch-as %json feed]
::
++  listening  (~(has by wex.bowl) [/feed our.bowl %trunk])
::
++  runs
  |=  app=term
  .^(? %gu /(scot %p our.bowl)/[app]/(scot %da now.bowl)/$)
::
::  +policy: who the owner lets call, which Trunk keeps
::
++  policy
  ^-  (unit [mode=?(%open %allow) allow=(set ship) block=(set ship)])
  ?.  (runs %trunk)  ~
  =/  raw
    .^(* %gx /(scot %p our.bowl)/trunk/(scot %da now.bowl)/policy/noun)
  (mole |.(;;([mode=?(%open %allow) allow=(set ship) block=(set ship)] raw)))
::
++  blocked
  ^-  (set ship)
  =/  pol  policy
  ?~(pol ~ block.u.pol)
::
::  the JSON readers go by these names, never exposed with =, : their core
::  carries all of zuse, and its +ring and others would hide ours
::
++  de  dejs:format
++  ds  dejs-soft:format
::
++  hex
  |=  c=@tD
  |(&((gte c '0') (lte c '9')) &((gte c 'a') (lte c 'f')))
::
::  THE PAGE
::
::  +told: what our own page says
::
++  told
  |=  jon=json
  ^-  (quip card _state)
  ?>  ?=([%o *] jon)
  ?>  =(1 ~(wyt by p.jon))
  =/  [what=@t arg=json]  (head ~(tap by p.jon))
  ?+    what  ~|([%calls-unknown what] !!)
  ::  we're calling someone
  ::
      %start
    =/  [id=@t who=@p]
      ((ot:de ~[id+so:de ship+(su:de ;~(pfix sig fed:ag))]) arg)
    ?>  &((good id) !=(who our.bowl))
    ?:  (~(has by live) id)  [~ state]
    =.  live  (~(put by live) id [who %out now.bowl ~ ~])
    ::  theirs rings now, unless that ship seems to be off
    ::
    ?:  (gth (~(gut by busy) who 0) ring-cap)  [(changed id) state]
    =^  said  state  (tell-ship who %calls-ring-1 !>(id))
    [(weld (changed id) said) state]
  ::  ...and this is how they can connect. Their %calls gets a copy, unless
  ::  that ship seems to be off
  ::
      %offer
    =/  [id=@t sdp=@t fpr=@t]  ((ot:de ~[id+so:de sdp+so:de fpr+so:de]) arg)
    =/  had  (~(got by live) id)
    ?>  &(=(%out dir.had) (lte (met 3 sdp) sdp-cap) (lte (met 3 fpr) 256))
    ?:  (gth (~(gut by busy) who.had 0) +(ring-cap))  [~ state]
    (send who.had [%offer id sdp fpr])
  ::  someone picked up: us, or them
  ::
      %answered
    =/  id  (so:de arg)
    =/  had  (~(get by live) id)
    ?:  |(?=(~ had) ?=(^ up.u.had))  [~ state]
    =.  live  (~(put by live) id u.had(up `now.bowl, offer ~))
    [(changed id) state]
  ::  it's over
  ::
      %end
    =/  [id=@t how=@t]  ((ot:de ~[id+so:de how+so:de]) arg)
    =/  had  (~(get by live) id)
    ?~  had  [~ state]
    ::  past this it was told of neither, so there's nothing to take back
    ::
    =/  tell=?
      ?&  =(%out dir.u.had)
          ?=(~ up.u.had)
          (lte (~(gut by busy) who.u.had 0) (add 2 ring-cap))
      ==
    =^  done  state  (over id ;;(how:calls how))
    ?.  tell  [done state]
    =^  said  state  (send who.u.had [%end id])
    [(weld done said) state]
  ::  someone was added before they answered, so it's a group call now, and
  ::  they've been asked onto that. It wasn't a call by itself
  ::
      %became
    =/  id  (so:de arg)
    =/  had  (~(get by live) id)
    ?.  &(?=(^ had) =(%out dir.u.had) ?=(~ up.u.had))  [~ state]
    =^  said  state  (send who.u.had [%end id])
    =^  gone  state  (unring id)
    [(weld said gone) state]
  ::  we're on a group call. .who is on it, and .members is everyone who
  ::  should know there is one. %moved: it was a call with one person, who's
  ::  coming too, so nobody has to be rung
  ::
      ?(%joined %moved)
    =/  [host=@p name=@t title=@t who=(list @p) all=(list @p)]
      %.  arg
      %-  ot:de
      :~  host+a-ship  name+so:de  title+so:de
          who+(ar:de a-ship)  members+(ar:de a-ship)
      ==
    ?>  (good name)
    =/  had  (~(get by lines) [host name])
    ::  with several people, whoever started it says who they are, and may
    ::  have told us of more than our page knows of yet
    ::
    =?  title  &(?=(^ had) !=(our.bowl host) (among name title.u.had))
      title.u.had
    =/  new=line:calls
      :*  title
          (~(gas in *(set ship)) [our.bowl who])
          ?~(had now.bowl at.u.had)
          ?~(had `now.bowl ?~(up.u.had `now.bowl up.u.had))
          &
          &
          %-  ~(gas in *(set ship))
          ?.((among name title) all (weld all (party title)))
      ==
    =.  lines  (~(put by lines) [host name] new)
    ?:  |(=(%moved what) &(?=(^ had) told.u.had))
      [(line-changed [host name]) state]
    =^  said  state
      ?:  &(=(our.bowl host) (among name title))  (invite name title all |)
      (spread all [%on host name])
    [(weld (line-changed [host name]) said) state]
  ::  more people for the call we're on, which we started. Or some of the
  ::  same again, who haven't come
  ::
      %invite
    =/  [name=@t title=@t who=(list @p)]
      ((ot:de ~[name+so:de title+so:de who+(ar:de a-ship)]) arg)
    =/  had  (~(get by lines) [our.bowl name])
    ?>  &(?=(^ had) ?=(^ up.u.had) (among name title))
    =/  more  !=(title title.u.had)
    =.  lines
      %+  ~(put by lines)  [our.bowl name]
      u.had(title title, all (~(gas in all.u.had) who), told &)
    =^  said  state  (invite name title who more)
    [(weld (line-changed [our.bowl name]) said) state]
  ::  don't ring for this one: we've turned it down, or are on our way to it
  ::
      %hush
    =/  [host=@p name=@t title=@t]
      ((ot:de ~[host+a-ship name+so:de title+so:de]) arg)
    ?>  &((good name) (lte (met 3 title) title-cap))
    =/  had  (~(get by lines) [host name])
    =/  new=line:calls
      ?^  had  u.had(was &)
      [title ~ now.bowl ~ & & ~]
    =.  lines  (~(put by lines) [host name] new)
    [(line-changed [host name]) state]
  ::  ...and now we're not. .who still is
  ::
      %left
    =/  [host=@p name=@t who=(list @p) all=(list @p)]
      %.  arg
      %-  ot:de
      :~  host+a-ship  name+so:de
          who+(ar:de a-ship)  members+(ar:de a-ship)
      ==
    =/  had  (~(get by lines) [host name])
    ?~  had  [~ state]
    ?~  up.u.had  [~ state]
    =/  new=recent:calls
      :*  (rap 3 (scot %p host) '/' name '/' (scot %da u.up.u.had) ~)
          host  ?:(&(!=(our.bowl host) (among name title.u.had)) %in %out)
          u.up.u.had  %talked  (sub now.bowl u.up.u.had)
          `[[host name] title.u.had]
      ==
    =.  recents  (scag recents-cap `(list recent:calls)`[new recents])
    =/  rest  (~(del in (~(gas in *(set ship)) who)) our.bowl)
    ?.  =(~ rest)
      =.  lines  (~(put by lines) [host name] u.had(who rest, up ~))
      [[(show %recents) (line-changed [host name])] state]
    =.  lines  (~(del by lines) [host name])
    =^  said  state  (spread all [%off host name])
    [[(show %recents) (weld (line-changed [host name]) said)] state]
  ::  who's blocked in Trunk has changed
  ::
      %tidy  tidy
  ::  what Trunk told the page. Not needed once Trunk tells us itself
  ::
      %heard           ?:(fed [~ state] (hear arg))
      %clear-recents
    =.  recents  ~
    =.  unseen   ~
    [~[(show %recents)] state]
  ::  the person has looked at their recents
  ::
      %seen
    ?:  =(~ unseen)  [~ state]
    =.  unseen  ~
    [~[(show %recents)] state]
  ::
      %forget
    =/  id  (so:de arg)
    =.  recents  (skip recents |=(r=recent:calls =(id id.r)))
    =.  unseen   (~(del in unseen) id)
    [~[(show %recents)] state]
  ::  delete a voicemail we left: it's gone, and can't be played any more
  ::
      %forget-sent
    =/  id  (so:de arg)
    =.  sent  (skip sent |=(s=sent:calls =(id id.s)))
    [~[(show %voices)] state]
  ::  ...or one for us, which leaves theirs as it is
  ::
      %forget-voice
    =/  [who=@p id=@t]  ((ot:de ~[ship+a-ship id+so:de]) arg)
    =.  inbox  (skip inbox |=(l=left:calls &(=(id id.l) =(who who.l))))
    [[(show %voices) (saw-voice who id)] state]
  ==
::
++  good  |=(id=@t &(!=('' id) (lte (met 3 id) id-cap)))
::
::  WHAT TRUNK SAYS
::
::  +hear: one of its updates, as JSON. Anything we don't use or can't read
::  is let go: a crash here would close the subscription.
::
++  hear
  |=  jon=json
  ^-  (quip card _state)
  ?.  ?=([%o *] jon)  [~ state]
  ::  who's on a line. Its host's Trunk says so whenever that changes
  ::
  =/  on  (~(get by p.jon) 'on-line')
  ?^  on
    =/  got
      ((ot:ds ~[from+a-ship-soft name+so:ds who+(ar:ds a-ship-soft)]) u.on)
    ?~  got  [~ state]
    =/  [host=@p name=@t who=(list @p)]  u.got
    (on-line [host name] (~(gas in *(set ship)) who))
  =/  gone  (~(get by p.jon) 'shut')
  ?^  gone
    =/  got  ((ot:ds ~[from+a-ship-soft name+so:ds]) u.gone)
    ?~(got [~ state] (on-line u.got ~))
  =/  done  (~(get by p.jon) 'handled')
  ::  one of our own devices picked up, turned it down or hung up. Ours to
  ::  act on only while it's ringing here and nothing of ours took it
  ::
  ?:  ?=([~ %s *] done)
    =/  had  (~(get by live) p.u.done)
    ?.  &(?=(^ had) =(%in dir.u.had) ?=(~ up.u.had))  [~ state]
    (over p.u.done %other)
  =/  got  (~(get by p.jon) 'recv')
  ?~  got  [~ state]
  =/  recv
    ((ot:ds ~[from+(su:ds ;~(pfix sig fed:ag)) sig+some]) u.got)
  ?~  recv  [~ state]
  =/  [who=@p sig=json]  u.recv
  ?.  ?=([%o *] sig)  [~ state]
  =/  one  ~(tap by p.sig)
  ?.  ?=([^ ~] one)  [~ state]
  =*  what  p.i.one
  =*  arg   q.i.one
  =/  id  ((ot:ds ~[id+so:ds]) arg)
  ?~  id  [~ state]
  ?:  =('ring' what)  (ring who u.id ~)
  ?:  =('offer' what)
    =/  how  ((ot:ds ~[sdp+so:ds fpr+so:ds]) arg)
    ?~  how  [~ state]
    ::  an offer comes after its ring. One for a call we never heard of, or
    ::  that's over, isn't a new call
    ::
    ?.  (~(has by live) u.id)  [~ state]
    (ring who u.id how)
  =/  had  (~(get by live) u.id)
  ?.  &(?=(^ had) =(who who.u.had))  [~ state]
  ?:  =('hangup' what)
    (over u.id ?:(=(%in dir.u.had) %missed %unanswered))
  ?:  =('reject' what)  (over u.id %declined)
  [~ state]
::
::  +ring: someone's calling us, or here is how to connect to them
::
++  ring
  |=  [who=ship id=@t offer=(unit [sdp=@t fpr=@t])]
  ^-  (quip card _state)
  ?.  &((good id) !=(who our.bowl))  [~ state]
  =?  offer  ?=(^ offer)
    ?.  &((lte (met 3 sdp.u.offer) sdp-cap) (lte (met 3 fpr.u.offer) 256))
      ~
    offer
  =/  had  (~(get by live) id)
  ?^  had
    ?.  ?&  =(who who.u.had)
            =(%in dir.u.had)
            ?=(~ up.u.had)
            ?=(^ offer)
            !=(offer offer.u.had)
        ==
      [~ state]
    =.  live  (~(put by live) id u.had(offer offer))
    [~[(show %live)] state]
  ::  hung up already, and this is a late copy
  ::
  ?:  (lien recents |=(r=recent:calls =(id id.r)))  [~ state]
  ::  a ship rings us with one call at a time: a new one ends the last
  ::
  =/  before=(list @t)
    %+  murn  ~(tap by live)
    |=  [i=@t c=call:calls]
    ?:(&(=(who who.c) =(%in dir.c) ?=(~ up.c)) `i ~)
  =^  cards  state
    =|  out=(list card)
    |-  ^-  (quip card _state)
    ?~  before  [out state]
    =^  more  state  (over i.before %missed)
    $(before t.before, out (weld out more))
  ?:  (gte ~(wyt by live) live-cap)  [cards state]
  =.  live  (~(put by live) id [who %in now.bowl ~ offer])
  [(weld cards (changed id)) state]
::
::  +over: a call ended. One that was answered was talked on, however it
::  came to an end
::
++  over
  |=  [id=@t =how:calls]
  ^-  (quip card _state)
  =/  had  (~(get by live) id)
  ?~  had  [~ state]
  =/  new=recent:calls
    :*  id  who.u.had  dir.u.had  at.u.had
        ?^(up.u.had %talked how)
        ?~(up.u.had ~s0 (sub now.bowl u.up.u.had))
        ~
    ==
  =.  live     (~(del by live) id)
  =?  unseen   &(=(%in dir.new) =(%missed how.new))  (~(put in unseen) id)
  =.  recents  (scag recents-cap `(list recent:calls)`[new recents])
  :_  state
  :+  (show %live)  (show %recents)
  (starscape (frond:enjs:format 'done' (pairs:enjs:format (named id))))
::
::  +unring: one that became a group call, so it's not in recents
::
++  unring
  |=  id=@t
  ^-  (quip card _state)
  =.  live  (~(del by live) id)
  :_  state
  :-  (show %live)
  (starscape (frond:enjs:format 'done' (pairs:enjs:format (named id))))
::
::  GROUP CALLS
::
++  a-ship       (su:de ;~(pfix sig fed:ag))
++  a-ship-soft  (su:ds ;~(pfix sig fed:ag))
::
::  +title-of: what a line is called, if it's one Trunk knows: ours, or one
::  its host has let us on
::
++  title-of
  |=  =flag:calls
  ^-  (unit @t)
  ?.  (runs %trunk)  ~
  =/  pre=path  /(scot %p our.bowl)/trunk/(scot %da now.bowl)
  =/  got=(unit @t)
    ?:  =(our.bowl host.flag)
      =/  raw  .^(* %gx (weld pre /rooms/noun))
      =/  all  (mole |.(;;((map @t [title=@t *]) raw)))
      ?~  all  ~
      =/  one  (~(get by u.all) name.flag)
    ?~(one ~ `title.u.one)
    =/  raw  .^(* %gx (weld pre /lines/noun))
    =/  all  (mole |.(;;((map [ship @t] [title=@t *]) raw)))
    ?~  all  ~
    =/  one  (~(get by u.all) flag)
    ?~(one ~ `title.u.one)
  ?~  got  ~
  ?:(=('' u.got) `name.flag got)
::
::  +prune: forget calls on lines Trunk no longer has. A host can close one
::  while no page of ours is there to hear of it. Looked at when a page
::  opens
::
++  prune
  ^-  (quip card _state)
  =/  old=(list flag:calls)
    %+  murn  ~(tap by lines)
    |=  [=flag:calls =line:calls]
    ?^  (title-of flag)  ~
    ::  just begun: Trunk may not have heard yet
    ::
    ?:  (lth now.bowl (add (fall up.line at.line) ~m1))  ~
    `flag
  =|  cards=(list card)
  |-  ^-  (quip card _state)
  ?~  old  [cards state]
  =^  more  state  (line-over i.old)
  $(old t.old, cards (weld cards more))
::
::  +tidy: stop what's ringing from anyone who's blocked. Trunk lets nothing
::  more through from them, so we'd never hear that they gave up
::
++  tidy
  ^-  (quip card _state)
  =/  no  blocked
  ?:  =(~ no)  [~ state]
  =/  ids=(list @t)
    %+  murn  ~(tap by live)
    |=  [id=@t =call:calls]
    ?:(&(=(%in dir.call) ?=(~ up.call) (~(has in no) who.call)) `id ~)
  =/  flags=(list flag:calls)
    %+  murn  ~(tap by lines)
    |=  [=flag:calls =line:calls]
    ?:(&(?=(~ up.line) (~(has in no) host.flag)) `flag ~)
  =|  cards=(list card)
  |-  ^-  (quip card _state)
  ?^  ids
    =^  more  state  (over i.ids %declined)
    $(ids t.ids, cards (weld cards more))
  ?~  flags  [cards state]
  =.  lines  (~(jab by lines) i.flags |=(=line:calls line(was &)))
  =^  more  state  (line-over i.flags)
  $(flags t.flags, cards (weld cards more))
::
::  +line-over: nobody's on it any more. If we were asked onto it by name
::  and never came or said no, we missed it
::
++  line-over
  |=  =flag:calls
  ^-  (quip card _state)
  =/  had  (~(get by lines) flag)
  ?~  had  [~ state]
  =.  lines  (~(del by lines) flag)
  ?.  ?&  !was.u.had
          !=(our.bowl host.flag)
          (among name.flag title.u.had)
      ==
    [(line-changed flag) state]
  =/  new=recent:calls
    :*  (rap 3 (scot %p host.flag) '/' name.flag '/' (scot %da at.u.had) ~)
        host.flag  %in  at.u.had  %missed  ~s0  `[flag title.u.had]
    ==
  =.  recents  (scag recents-cap `(list recent:calls)`[new recents])
  =.  unseen   (~(put in unseen) id.new)
  [[(show %recents) (line-changed flag)] state]
::
::  CALLS WITH SEVERAL PEOPLE, not with a Tlon group. They happen on a line
::  too, on the ship of whoever starts one. It's named calls-, and what we
::  keep as its title is who's on the call, as ships. Trunk only tells the
::  members of a line its title, and keeps that short, so we tell each other.
::
++  among
  |=  [name=@t title=@t]
  ^-  ?
  &(=('calls-' (end [3 6] name)) !=(~ (party title)))
::
++  party
  |=  title=@t
  ^-  (list ship)
  ?:  (gth (met 3 title) title-cap)  ~
  (fall (rush title (more (jest ', ') ;~(pfix sig fed:ag))) ~)
::
++  listing
  |=  on=(list ship)
  ^-  @t
  (rap 3 (join ', ' (turn on |=(who=ship (scot %p who)))))
::
::  +known-as: the title we keep for a line, from the one Trunk has. With
::  several people, if we haven't been told who, it's those we know of
::
++  known-as
  |=  [=flag:calls title=@t who=(set ship)]
  ^-  @t
  ?.  &(=('calls-' (end [3 6] name.flag)) =(plain-title title))  title
  =/  rest  (~(del in (~(put in who) our.bowl)) host.flag)
  (listing host.flag ~(tap in rest))
::
::  +invite: ask these onto a call of ours. .more: and tell those who were
::  asked before that there are more
::
++  invite
  |=  [name=@t title=@t who=(list ship) more=?]
  ^-  (quip card _state)
  =/  on     (party title)
  =/  asked  (~(gas in *(set ship)) who)
  =/  no     blocked
  =/  to=(list ship)
    %+  skip  ~(tap in ?.(more asked (~(gas in asked) on)))
    |=  who=ship
    ?|  =(who our.bowl)
        (~(has in no) who)
        (gth (~(gut by busy) who 0) ring-cap)
    ==
  =|  cards=(list card)
  |-  ^-  (quip card _state)
  ?~  to  [cards state]
  =^  said  state
    (tell-ship i.to %calls-invite-2 !>([name on (~(has in asked) i.to)]))
  $(to t.to, cards (weld said cards))
::
::  +invited: another ship asks us onto a call of its own. It rings, if they
::  may ring us. If not .ring, it only says who's been asked by now
::
++  invited
  |=  [name=@t title=@t ring=?]
  ^-  (quip card _state)
  =*  who  src.bowl
  ?.  &((may-ring who) (good name) (among name title))  [~ state]
  =/  on  (party title)
  ?.  &(?=(^ (find ~[who] on)) ?=(^ (find ~[our.bowl] on)))  [~ state]
  =/  had  (~(get by lines) [who name])
  ?:  &(?=(~ had) !ring)  [~ state]
  ?:  &(?=(^ had) |(?=(^ up.u.had) !ring))
    =/  all  ?~(all.u.had ~ (~(gas in `(set ship)`all.u.had) on))
    =.  lines  (~(put by lines) [who name] u.had(title title, all all))
    [(line-changed [who name]) state]
  =/  theirs
    (lent (skim ~(tap in ~(key by lines)) |=(=flag:calls =(who host.flag))))
  ?:  &(?=(~ had) (gte theirs live-cap))  [~ state]
  =/  new=line:calls
    ?~  had  [title (sy who ~) now.bowl ~ | & ~]
    u.had(title title, who (~(put in who.u.had) who), was |, told &)
  =.  lines  (~(put by lines) [who name] new)
  ::  if they were ringing us by ourselves, this is instead
  ::
  =/  instead=(list @t)
    %+  murn  ~(tap by live)
    |=  [id=@t =call:calls]
    ?:(&(=(who who.call) =(%in dir.call) ?=(~ up.call)) `id ~)
  =/  cards  (line-changed [who name])
  |-  ^-  (quip card _state)
  ?~  instead  [cards state]
  =^  gone  state  (unring i.instead)
  $(instead t.instead, cards (weld cards gone))
::
::  +on-line: who's on a line, from its host
::
++  on-line
  |=  [=flag:calls who=(set ship)]
  ^-  (quip card _state)
  =/  had  (~(get by lines) flag)
  ::  just after our page joins, the host may not have heard so yet. Later
  ::  than that, if the host says we're not on it, our page is gone. This has
  ::  to be less than the minute and a half the host takes to notice
  ::
  =/  here=?
    ?&  ?=(^ had)
        ?=(^ up.u.had)
        |((~(has in who) our.bowl) (lth now.bowl (add u.up.u.had ~m1)))
    ==
  =?  who  here  (~(put in who) our.bowl)
  ?:  =(~ who)
    ?~  had  [~ state]
    ::  the last few may have left at once, each thinking another was still
    ::  there. Whoever hears this first tells the rest
    ::
    =^  gone  state  (line-over flag)
    =^  said  state  (spread ~(tap in all.u.had) [%off flag])
    [(weld gone said) state]
  ?^  had
    =/  new  u.had(who who, up ?:(here up.u.had ~))
    ?:  =(new u.had)  [~ state]
    =.  lines  (~(put by lines) flag new)
    [(line-changed flag) state]
  =/  title  (title-of flag)
  ?~  title  [~ state]
  =.  u.title  (known-as flag u.title who)
  ::  one with several people rings like a call from its host. One of our own
  ::  doesn't ring us
  ::
  =/  one  (among name.flag u.title)
  =/  own  =(our.bowl host.flag)
  ?:  &(one !own !(may-ring host.flag))  [~ state]
  =.  lines  (~(put by lines) flag [u.title who now.bowl ~ &(one own) | ~])
  [(line-changed flag) state]
::
::  +heard-group: another member's %calls, about a call in a group. Only
::  for a line Trunk knows, so a stranger can't make one up
::
++  heard-group
  |=  =notice:calls
  ^-  (quip card _state)
  =/  pol  policy
  ?:  |(?=(~ pol) (~(has in block.u.pol) src.bowl))  [~ state]
  =*  flag  flag.notice
  =/  had  (~(get by lines) flag)
  ?-    -.notice
      %on
    =/  title  (title-of flag)
    ?~  title  [~ state]
    =.  u.title  (known-as flag u.title (sy src.bowl ~))
    ?:  ?&  ?=(~ had)
            (among name.flag u.title)
            |(=(our.bowl host.flag) !(may-ring host.flag))
        ==
      [~ state]
    =/  new=line:calls
      ?~  had  [u.title (sy src.bowl ~) now.bowl ~ | & ~]
      u.had(who (~(put in who.u.had) src.bowl), told &)
    =.  lines  (~(put by lines) flag new)
    [(line-changed flag) state]
  ::
      %off
    ?~  had  [~ state]
    ?^  up.u.had  [~ state]
    ::  a ship that's away may hear this before it hears from us that it was
    ::  on. So whoever we told, and hasn't answered, is told by us as well
    ::
    =/  away  (skim ~(tap in all.u.had) |=(w=ship (gth (~(gut by busy) w 0) 0)))
    =^  gone  state  (line-over flag)
    =^  said  state  (spread away [%off flag])
    [(weld gone said) state]
  ==
::
::  +spread: tell the group. A ship that seems to be off isn't sent more, but
::  for the %off that follows an %on: when it's back it gets both, and
::  nothing is left ringing. Nobody who's blocked is rung
::
++  spread
  |=  [all=(list ship) =notice:calls]
  ^-  (quip card _state)
  =/  most  ?:(?=(%on -.notice) ring-cap +(ring-cap))
  =/  no    ?:(?=(%on -.notice) blocked ~)
  =/  to=(list ship)
    %+  skip  ~(tap in (~(gas in *(set ship)) all))
    |=  who=ship
    ?|  =(who our.bowl)
        (~(has in no) who)
        (gth (~(gut by busy) who 0) most)
    ==
  ::  people who were each asked all hear of it, or it'd go on ringing
  ::
  =?  to  !=('calls-' (end [3 6] name.flag.notice))  (scag spread-cap to)
  =|  cards=(list card)
  |-  ^-  (quip card _state)
  ?~  to  [cards state]
  =.  busy  (~(put by busy) i.to +((~(gut by busy) i.to 0)))
  =/  =card
    :*  %pass  /peer/(scot %p i.to)  %agent  [i.to %calls]
        %poke  %calls-group-1  !>(notice)
    ==
  $(to t.to, cards [card cards])
::
::  +line-changed: tell the page and Starscape
::
++  line-changed
  |=  =flag:calls
  ^-  (list card)
  =/  id=@t  (rap 3 'line/' (scot %p host.flag) '/' name.flag ~)
  =/  had  (~(get by lines) flag)
  :-  (show %lines)
  %-  starscape
  ?:  |(?=(~ had) &(=(~ who.u.had) =(~ up.u.had)))
    (frond:enjs:format 'done' (pairs:enjs:format (named id)))
  =/  one   (among name.flag title.u.had)
  =/  ring  &(=(~ up.u.had) !was.u.had !(~(has in who.u.had) our.bowl))
  =/  rest  (skip (party title.u.had) |=(w=ship =(w our.bowl)))
  =/  title=@t
    ?.  one  (cat 3 ?~(up.u.had 'Call in ' 'On a call in ') title.u.had)
    ?:  ring  (cat 3 (called host.flag) ' is calling')
    (cat 3 ?~(up.u.had 'Call with ' 'On a call with ') (names rest))
  =/  text=@t
    ?.  &(one ring)  (names ~(tap in (~(del in who.u.had) our.bowl)))
    =/  also  (skip rest |=(w=ship =(w host.flag)))
    ?~(also '' (cat 3 'With you and ' (names also)))
  %+  frond:enjs:format  'active'
  %-  pairs:enjs:format
  %+  weld  (named id)
  ^-  (list [@t json])
  :~  ['title' s+title]
      ['text' s+text]
      ['link' s+'/apps/calls']
      ['ring' b+ring]
      ['since' (time:enjs:format at.u.had)]
      ['minutes' (numb:enjs:format 720)]
  ==
::
::  +names: a few of them, and how many more
::
++  names
  |=  who=(list ship)
  ^-  @t
  =/  all=(list @t)  (turn (scag 3 who) called)
  =/  more  (sub (lent who) (lent all))
  =?  all  (gth more 0)  (snoc all (rap 3 (scot %ud more) ' more' ~))
  (rap 3 (join ', ' all))
::
::  OTHER SHIPS
::
++  heard-peer
  |=  =peer:calls
  ^-  (quip card _state)
  ?-    -.peer
      %ask   (asked id.peer)
  ::
      %give
    ::  only the broker, and only about what we asked
    ::
    =/  mine  ask
    ?.  &(=(src.bowl broker) ?=(^ mine) =(id.u.mine id.peer))  [~ state]
    (answered answer.peer)
  ::
      %offer
    ?.  (may-ring src.bowl)  [~ state]
    (ring src.bowl id.peer `[sdp fpr]:peer)
  ::
      %end
    =/  had  (~(get by live) id.peer)
    ?.  &(?=(^ had) =(src.bowl who.u.had))  [~ state]
    (over id.peer ?:(=(%in dir.u.had) %missed %unanswered))
  ==
::
::  +may-ring: the owner's say on who may call, which Trunk keeps. Trunk
::  checks its own calls; this is for the copy a caller's %calls sends.
::
++  may-ring
  |=  who=ship
  ^-  ?
  ?:  =(who our.bowl)  |
  =/  pol  policy
  ?~  pol  |
  ?:  (~(has in block.u.pol) who)  |
  |(=(%open mode.u.pol) (~(has in allow.u.pol) who))
::
::  +send: always on the one wire for a ship, so a ship costs one Ames flow
::  however often we call it
::
++  send
  |=  [who=ship =peer:calls]
  (tell-ship who %calls-peer-1 !>(peer))
::
++  tell-ship
  |=  [who=ship =cage]
  ^-  (quip card _state)
  =/  =card
    [%pass /peer/(scot %p who) %agent [who %calls] %poke cage]
  [~[card] state(busy (~(put by busy) who +((~(gut by busy) who 0))))]
::
::  VOICEMAIL
::
++  send-voice
  |=  [who=ship =voice:calls]
  ^-  (quip card _state)
  =/  =card
    :*  %pass  /peer/(scot %p who)  %agent  [who %calls]
        %poke  %calls-voice-1  !>(voice)
    ==
  [~[card] state(busy (~(put by busy) who +((~(gut by busy) who 0))))]
::
::  +leave: our page recorded one. If their ship is off, it hears of it
::  when it's back
::
++  leave
  |=  [eyre-id=@ta line=request-line:server req=request:http]
  ^-  (quip card _state)
  =/  no  |=([code=@ud why=@t] [(give-json eyre-id code (frond:enjs:format 'error' s+why)) state])
  =/  args  (~(gas by *(map @t @t)) args.line)
  =/  who  (biff (~(get by args) 'ship') (cury slaw %p))
  =/  ms   (biff (~(get by args) 'ms') (curr rush dem))
  =/  type=(unit ?(%mp4 %webm))
    =/  said  (get-header:http 'content-type' header-list.req)
    ?:  =(`'audio/mp4' said)   `%mp4
    ?:  =(`'audio/webm' said)  `%webm
    ~
  ?:  |(?=(~ who) ?=(~ ms) ?=(~ type) ?=(~ body.req))  (no 400 'unreadable')
  ?:  =(u.who our.bowl)  (no 400 'unreadable')
  ?:  |(=(0 p.u.body.req) (gth p.u.body.req sound-cap))  (no 413 'too-big')
  ?:  (gte (lent sent) voice-cap)  (no 409 'full')
  =/  id=@t  (crip ((x-co:co 20) (end [3 10] (shas %calls-voice eny.bowl))))
  =/  lasted=@dr  (mul (min u.ms 60.000) (div ~s1 1.000))
  =.  sent  [[id u.who now.bowl lasted | u.type u.body.req] sent]
  =^  cards  state  (send-voice u.who [%left id now.bowl lasted])
  :_  state
  :-  (show %voices)
  (weld cards (give-json eyre-id 200 (frond:enjs:format 'id' s+id)))
::
::  +play: our page wants to hear one
::
++  play
  |=  [eyre-id=@ta from=@t id=@t]
  ^-  (quip card _state)
  =/  no  |=([code=@ud why=@t] [(give-json eyre-id code (frond:enjs:format 'error' s+why)) state])
  ?:  =('sent' from)
    =/  mine  (skim sent |=(s=sent:calls =(id id.s)))
    ?~  mine  (no 404 'gone')
    [(give-sound eyre-id sound.i.mine) state]
  =/  who  (slaw %p from)
  ?~  who  (no 404 'gone')
  ?.  (lien inbox |=(l=left:calls &(=(id id.l) =(u.who who.l))))
    (no 404 'gone')
  =/  had  (~(gut by wants) [u.who id] ~)
  ::  their ship has left several of ours unanswered, so it's off. It gets
  ::  those when it's back; no use in more
  ::
  ?:  &(=(~ had) (gte (~(gut by busy) u.who 0) 6))  (no 504 'away')
  =.  wants  (~(put by wants) [u.who id] (~(put in had) eyre-id))
  ?.  =(~ had)  [~ state]
  (send-voice u.who [%want id])
::
++  heard-voice
  |=  =voice:calls
  ^-  (quip card _state)
  =*  who  src.bowl
  =/  id=@t
    ?-  -.voice
      %left  id.voice
      %got   id.voice
      %want  id.voice
      %here  id.voice
    ==
  ?.  (good id)  [~ state]
  ?-    -.voice
      %left
    ?.  (may-ring who)  [~ state]
    ?:  (lien inbox |=(l=left:calls &(=(id id.l) =(who who.l))))
      [~ state]
    =/  new=left:calls
      [id who (min at.voice now.bowl) (min lasted.voice ~m1) |]
    =.  inbox  (scag voice-cap `(list left:calls)`[new inbox])
    =^  cards  state  (send-voice who [%got id])
    [:(weld ~[(show %voices)] (notify who id) cards) state]
  ::
      %got
    =.  sent
      %+  turn  sent
      |=(s=sent:calls ?:(&(=(id id.s) =(who who.s)) s(got &) s))
    [~[(show %voices)] state]
  ::  only the one it was left for may have it
  ::
      %want
    =/  mine
      (skim sent |=(s=sent:calls &(=(id id.s) =(who who.s))))
    (send-voice who [%here id ?~(mine ~ `sound.i.mine)])
  ::
      %here
    =/  pages  (~(gut by wants) [who id] ~)
    =.  wants  (~(del by wants) [who id])
    ?:  =(~ pages)  [~ state]
    =/  got  sound.voice
    =?  got  ?=(^ got)
      =/  size  p.octs.u.got
      ?:(|(=(0 size) (gth size sound-cap) (gth (met 3 q.octs.u.got) size)) ~ got)
    =/  out=(list card)
      %-  zing
      %+  turn  ~(tap in pages)
      |=  page=@ta
      ?^  got  (give-sound page u.got)
      (give-json page 404 (frond:enjs:format 'error' s+'gone'))
    ?~  got  [out state]
    =.  inbox
      %+  turn  inbox
      |=(l=left:calls ?:(&(=(id id.l) =(who who.l)) l(heard &) l))
    [:(weld out ~[(show %voices)] (saw-voice who id)) state]
  ==
::
::  +give-sound: the type is one of two we know, so what another ship sends
::  is never anything but sound to the browser
::
++  give-sound
  |=  [eyre-id=@ta =sound:calls]
  ^-  (list card)
  %+  give-simple-payload:app:server  eyre-id
  :_  `octs.sound
  :-  200
  :~  ['content-type' ?-(type.sound %mp4 'audio/mp4', %webm 'audio/webm')]
      ['cache-control' 'no-store']
      ['x-content-type-options' 'nosniff']
  ==
::
::  +notify: an ordinary notification, which Starscape shows with the rest
::
++  voice-rope  |=([who=ship id=@t] [~ ~ q.byk.bowl /voicemail/(scot %p who)/[id]])
++  notify
  |=  [who=ship id=@t]
  ^-  (list card)
  ?.  (runs %hark)  ~
  =/  yarn
    :*  (end [3 16] (shas %calls-notice eny.bowl))
        (voice-rope who id)
        now.bowl
        ~[[%ship who] ' left you a voicemail.']
        ::  after the #, so a window that's open changes tab and isn't loaded
        ::  again, which would end a call
        ::
        /apps/['calls#voicemail']
        ~
    ==
  [%pass /hark %agent [our.bowl %hark] %poke %hark-action !>([%add-yarn & & yarn])]~
::
++  saw-voice
  |=  [who=ship id=@t]
  ^-  (list card)
  ?.  (runs %hark)  ~
  [%pass /hark %agent [our.bowl %hark] %poke %hark-action !>([%saw-rope (voice-rope who id)])]~
::
::  A CALL SERVER, AS THE SHIP THAT WANTS ONE
::
::  +wants-server: our page is asking. We answer its request once the broker has
::  answered ours, so the keys go straight to the page and are never kept.
::
++  wants-server
  |=  eyre-id=@ta
  ^-  (quip card _state)
  =.  waiting  (~(put in waiting) eyre-id)
  ::  a question it hasn't received yet will still be answered
  ::
  =/  was  ask
  =/  asked=?
    ?&  ?=(^ was)
        ?|  (gth (~(gut by busy) broker 0) 0)
            (gth (add at.u.was ~s20) now.bowl)
    ==  ==
  ?:  asked  [~ state]
  =/  id=@uv  (end [3 16] (shas %calls-ask eny.bowl))
  =.  ask  `[id now.bowl]
  (send broker [%ask id])
::
++  answered
  |=  =answer:calls
  ^-  (quip card _state)
  =/  ids  ~(tap in waiting)
  :_  state(ask ~, waiting ~)
  %-  zing
  %+  turn  ids
  |=(id=@ta (give-json id (answer-json answer)))
::
++  answer-json
  |=  =answer:calls
  ^-  [code=@ud =json]
  =,  enjs:format
  ?:  ?=(%| -.answer)
    [?:(?=(%not-enabled p.answer) 403 503) (frond 'error' s+p.answer)]
  ::  it has to be ours: a server and a group made for this ship
  ::
  ?.  (ours our.bowl p.answer)
    [503 (frond 'error' s+'unavailable')]
  :-  200
  %-  pairs
  :~  :-  'sfu'
      %-  pairs
      :~  ['base' s+base.sfu.p.answer]
          ['group' s+group.sfu.p.answer]
          ['key' s+key.sfu.p.answer]
      ==
      :-  'ice'
      %+  frond  'servers'
      :-  %a
      %+  turn  ice.p.answer
      |=  =server:calls
      ^-  json
      (pairs ~[['url' s+url.server] ['user' s+user.server] ['cred' s+cred.server]])
  ==
::
++  ours
  |=  [who=ship =sfu:calls ice=(list server:calls)]
  ^-  ?
  ?&  =('https://' (end [3 8] base.sfu))
      =(group.sfu (rap 3 'ship-' (rsh 3 (scot %p who)) ~))
      !=('' key.sfu)
      (lte (lent ice) 8)
  ==
::
::  A CALL SERVER, AS THE BROKER
::
::  +asked: whoever sent this wants one. Ames says who they are, and that
::  is the only name that ever reaches the gateway.
::
++  asked
  |=  id=@uv
  ^-  (quip card _state)
  ?.  =(our.bowl broker)  [~ state]
  =*  who  src.bowl
  ?:  =('' key)  (send who [%give id %| %unavailable])
  =/  had  (~(get by asks) who)
  ::  already asking for them: the answer goes to the newest question
  ::
  ?:  &(?=(^ had) (gth (add at.u.had ~m1) now.bowl))
    [~ state(asks (~(put by asks) who u.had(id id)))]
  ?:  &(?=(~ had) (gte ~(wyt by asks) asks-cap))
    (send who [%give id %| %busy])
  :_  state(asks (~(put by asks) who [id now.bowl]))
  =/  body=@t
    (en:json:html (frond:enjs:format 'ship' s+(scot %p who)))
  =/  =request:http
    :*  %'POST'
        gateway
        ~[['content-type' 'application/json'] ['x-calls-key' key]]
        `(as-octs:mimes:html body)
    ==
  =|  conf=outbound-config:iris
  [%pass /gate/(scot %p who) %arvo %i %request request conf(redirects 0)]~
::
++  from-gateway
  |=  [who=ship res=client-response:iris]
  ^-  (quip card _state)
  =/  had  (~(get by asks) who)
  ?~  had  [~ state]
  =.  asks  (~(del by asks) who)
  (send who [%give id.u.had (gateway-answer who res)])
::
::  +gateway-answer: only what we expect gets through. Its own errors can
::  say more than a stranger should hear.
::
++  gateway-answer
  |=  [who=ship res=client-response:iris]
  ^-  answer:calls
  ?.  ?=(%finished -.res)  [%| %unavailable]
  =/  code  status-code.response-header.res
  ?:  =(403 code)  [%| %not-enabled]
  ?:  =(429 code)  [%| %busy]
  ?.  &(=(200 code) ?=(^ full-file.res))  [%| %unavailable]
  =/  jon  (de:json:html q.data.u.full-file.res)
  ?~  jon  [%| %unavailable]
  =/  got
    %.  u.jon
    %-  ot:ds
    :~  ship+so:ds
        sfu+(ot:ds ~[base+so:ds group+so:ds key+so:ds])
        ice+(ot:ds ~[servers+(ar:ds (ot:ds ~[url+so:ds user+so:ds cred+so:ds]))])
    ==
  ?~  got  [%| %unavailable]
  =/  [ship=@t =sfu:calls ice=(list server:calls)]  u.got
  ?.  &(=(ship (scot %p who)) (ours who sfu ice))  [%| %unavailable]
  [%& sfu ice]
::
::  STARSCAPE
::
::  +changed: a call began or was answered: tell the page and Starscape
::
++  changed
  |=  id=@t
  ^-  (list card)
  =/  had  (~(got by live) id)
  =/  name  (called who.had)
  =/  title=@t
    ?^  up.had  (cat 3 'Call with ' name)
    ?:  =(%in dir.had)  (cat 3 name ' is calling')
    (cat 3 'Calling ' name)
  :-  (show %live)
  %-  starscape
  %+  frond:enjs:format  'active'
  %-  pairs:enjs:format
  %+  weld  (named id)
  ^-  (list [@t json])
  :~  ['title' s+title]
      ['text' s+?:(=(name (scot %p who.had)) '' (scot %p who.had))]
      ['link' s+'/apps/calls']
      ['ring' b+&(=(%in dir.had) ?=(~ up.had))]
      ['since' (time:enjs:format (fall up.had at.had))]
      ::  the longest it takes, a day. We say when it's over, so this only
      ::  matters if we never can
      ::
      ['minutes' (numb:enjs:format 1.440)]
  ==
::
++  named
  |=  id=@t
  ^-  (list [@t json])
  ~[['app' s+'calls'] ['id' s+id]]
::
++  starscape
  |=  jon=json
  ^-  (list card)
  ?.  (runs %starscape)  ~
  :_  ~
  :*  %pass  /starscape  %agent  [our.bowl %starscape]
      %poke  %json  !>(jon)
  ==
::
::  +called: what we call someone: their nickname in Tlon, or their ship
::
++  called
  |=  who=ship
  ^-  @t
  =/  plain  (scot %p who)
  ?.  (runs %contacts)  plain
  =/  raw  .^(* %gx /(scot %p our.bowl)/contacts/(scot %da now.bowl)/all/noun)
  =/  nick
    %-  mole  |.
    =/  all  ;;((map ship [for=* sag=*]) raw)
    =/  one  (~(got by all) who)
    ;;(@t -:+:;;([wen=@ nick=@ *] for.one))
  ?~  nick  plain
  ?:  |(=('' u.nick) (gth (met 3 u.nick) 100))  plain
  u.nick
::
::  FOR THE PAGE
::
++  show
  |=  what=?(%live %recents %lines %voices)
  ^-  card
  :^  %give  %fact  ~[/ui]
  :-  %json
  !>  ^-  json
  ?-  what
    %live     show-live
    %recents  show-recents
    %lines    show-lines
    %voices   show-voices
  ==
::
++  show-live
  ^-  json
  =,  enjs:format
  %+  frond  'live'
  :-  %a
  %+  turn  ~(tap by live)
  |=  [id=@t =call:calls]
  ^-  json
  %-  pairs
  :~  ['id' s+id]
      ['ship' s+(scot %p who.call)]
      ['dir' s+dir.call]
      ['at' (time at.call)]
      ['up' ?~(up.call ~ (time u.up.call))]
      :-  'offer'
      ?~  offer.call  ~
      (pairs ~[['sdp' s+sdp.u.offer.call] ['fpr' s+fpr.u.offer.call]])
  ==
::
++  show-lines
  ^-  json
  =,  enjs:format
  %+  frond  'lines'
  :-  %a
  %+  turn  ~(tap by lines)
  |=  [=flag:calls =line:calls]
  ^-  json
  %-  pairs
  :~  ['host' s+(scot %p host.flag)]
      ['name' s+name.flag]
      ['title' s+title.line]
      ['who' a+(turn ~(tap in who.line) |=(w=@p `json`s+(scot %p w)))]
      ['at' (time at.line)]
      ['up' ?~(up.line ~ (time u.up.line))]
      ['ring' b+&(=(~ up.line) !was.line)]
  ==
::
++  show-voices
  ^-  json
  =,  enjs:format
  %-  pairs
  :~  :+  'voicemail'  %a
      %+  turn  inbox
      |=  l=left:calls
      %-  pairs
      :~  ['id' s+id.l]
          ['ship' s+(scot %p who.l)]
          ['at' (time at.l)]
          ['ms' (numb (div (mul lasted.l 1.000) ~s1))]
          ['heard' b+heard.l]
      ==
      :+  'sent'  %a
      %+  turn  sent
      |=  s=sent:calls
      %-  pairs
      :~  ['id' s+id.s]
          ['ship' s+(scot %p who.s)]
          ['at' (time at.s)]
          ['ms' (numb (div (mul lasted.s 1.000) ~s1))]
          ['got' b+got.s]
      ==
  ==
::
++  show-recents
  ^-  json
  =,  enjs:format
  %-  pairs
  :~  ['missed' (numb (lent (skim recents |=(r=recent:calls (~(has in unseen) id.r)))))]
      ['recents' show-list]
  ==
::
++  show-list
  ^-  json
  =,  enjs:format
  :-  %a
  %+  turn  recents
  |=  r=recent:calls
  ^-  json
  %-  pairs
  :~  ['id' s+id.r]
      ['ship' s+(scot %p who.r)]
      ['dir' s+dir.r]
      ['at' (time at.r)]
      ['how' s+how.r]
      ['lasted' (numb (div lasted.r ~s1))]
      :-  'group'
      ?~  in.r  ~
      %-  pairs
      :~  ['host' s+(scot %p host.flag.u.in.r)]
          ['name' s+name.flag.u.in.r]
          ['title' s+title.u.in.r]
      ==
  ==
::
::  THE WEB
::
++  respond
  |=  [eyre-id=@ta req=inbound-request:eyre]
  ^-  (quip card _state)
  =/  line=request-line:server
    (parse-request-line:server url.request.req)
  =/  out  |=(p=simple-payload:http (give-simple-payload:app:server eyre-id p))
  ::  the icon is on the launcher, which anyone may look at
  ::
  ?:  ?&  ?=(%'GET' method.request.req)
          ?=([%apps %calls %icon ~] site.line)
      ==
    [(out (serve line header-list.request.req)) state]
  ?.  authenticated.req
    [(out (login-redirect:gen:server request.req)) state]
  ?:  ?=([%apps %calls %setup ~] site.line)
    ::  another site can't ask for JSON without the browser asking us first
    ::
    ?.  ?&  ?=(%'POST' method.request.req)
            .=  `'application/json'
            (get-header:http 'content-type' header-list.request.req)
        ==
      [(out [[405 ~] ~]) state]
    (wants-server eyre-id)
  ::  audio can't be sent from another site without the browser asking us
  ::  first, either
  ::
  ?:  &(?=(%'POST' method.request.req) ?=([%apps %calls %voicemail ~] site.line))
    (leave eyre-id line request.req)
  ?:  ?&  ?=(%'GET' method.request.req)
          ?=([%apps %calls %sound @ @ ~] site.line)
      ==
    (play eyre-id &4.site.line &5.site.line)
  ?.  ?=(%'GET' method.request.req)  [(out [[405 ~] ~]) state]
  [(out (serve line header-list.request.req)) state]
::
++  give-json
  |=  [eyre-id=@ta code=@ud =json]
  ^-  (list card)
  %+  give-simple-payload:app:server  eyre-id
  :_  `(json-to-octs:server json)
  [code ~[['content-type' 'application/json'] ['cache-control' 'no-store']]]
::
::  +serve: a file from /web. An address with no extension is the page.
::  Each has a tag that changes when it does, so a commit shows at once
::  while an unchanged file costs only a short answer.
::
++  serve
  |=  [line=request-line:server heads=header-list:http]
  ^-  simple-payload:http
  =/  ext=@ta  (fall ext.line %html)
  =/  file=path
    ?~  ext.line  /index/html
    (weld (slag 2 site.line) (drop ext.line))
  =/  full=path
    (weld /(scot %p our.bowl)/[q.byk.bowl]/(scot %da now.bowl)/web file)
  ?.  .^(? %cu full)  not-found:gen:server
  =/  tag=@t  (rap 3 '"' (scot %uv .^(@uvI %cz full)) '"' ~)
  =/  heads-out=(list [@t @t])
    :~  ['etag' tag]
        ['cache-control' 'private, no-cache']
    ==
  ?:  =(`tag (get-header:http 'if-none-match' heads))
    [[304 heads-out] ~]
  :_  `(as-octs:mimes:html .^(@ %cx full))
  :-  200
  :_  heads-out
  :-  'content-type'
  ?+  ext  'application/octet-stream'
    %html  'text/html; charset=utf-8'
    %css   'text/css; charset=utf-8'
    %js    'text/javascript; charset=utf-8'
    %svg   'image/svg+xml'
  ==
--
