# Calls

Voice, video and screen sharing with anyone on Urbit.

- Call one person, several people, or a Tlon group. People can be added while
  a call is going on.
- Share your camera or screen, zoom in on what others share, blur what's
  behind you, and record.
- Leave a voicemail for someone who doesn't answer. The sound stays on your
  own ship until they play it.
- Add people to your Tlon contacts, add them as a pal, and give them your own
  nickname or photo. Whoever you add in Pals becomes a contact in Tlon too, and
  an arrow by a name shows who added whom. Photos go in your ship's own S3
  storage.
- Block someone from their info. The block is Trunk's, so it holds in every
  app that calls through Trunk.
- In [Starscape](https://github.com/GlueWear/starscape), calls show as active
  notifications and Calls has a card on the desktop. If Tlon is open there,
  whoever you're chatting with is on top of your contacts.

## Install

```
|install ~nolset %calls
```

Open Calls from your home screen. It needs
[%trunk](https://github.com/gwbtc/trunk), which makes the connections, and
offers to install it if you don't have it. The first time, Calls asks `~nolset`
for a call server and sets that up in Trunk. If Trunk already has a call
server, it's left as it is.

## How it works

The page does the calling, through your own ship's Trunk, so people with Calls
and people with Talon can be on the same group call. A call with one person
goes straight between the two of you where it can. A group call goes through the
call server of the ship that hosts it.

The agent is there for when the page isn't open. It hears of calls from other
ships, keeps recent calls and voicemail, and tells Starscape. If your Trunk can tell
other apps about calls, you can allow that for Calls in Trunk, and then calls from
any app that uses Trunk ring here with no page open.

The agent doesn't poll and has no repeating timers. Its one clock is set when
someone rings you, for that call alone, in case their ship drops off before it can
say that it gave up.

Each ship gets its own keys for the call server. They go from `~nolset` to your
Trunk, and Calls doesn't keep them.

## Desk

- `app/calls.hoon`: the agent. What it does is at the top of the file.
- `sur/calls.hoon`: what ships say to each other, and what an agent keeps.
- `mar/calls/`: the marks for those. Their shapes never change; new ones are
  added instead.
- `web/`: the page and the Starscape card. There's no build step.

## Install on a development ship

Calls targets `[%zuse 408]`.

1. Run `|new-desk %calls` and then `|mount %calls` in Dojo.
2. Copy `app`, `lib`, `mar`, `sur`, `web`, `desk.bill`, `desk.docket-0` and
   `sys.kelvin` into the mounted `calls/` directory.
3. Run `|commit %calls` and then `|install our %calls`. While signed in to your
   ship, open `/apps/calls`.

## License

MIT. See [LICENSE](LICENSE). Third-party parts are listed in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
