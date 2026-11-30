## Work item - dimmer experiments

- [@dimmer: old build vs current](lody://session/00000000-0000-4000-8000-000000000011?workspace=localworkspace)
  - two variants: the old build, and the current one
  - not sure the session fork is the timeline, or the timeline is a new thing.
  - AGENT: `timeline` is a **separate journaled-facts log**; [branch test](nowledgemem://thread/00000000-0000-4000-8000-000000000021)

## Work item - reporting skill

- [@Reporting skill: creation, eval, review](lody://session/00000000-0000-4000-8000-000000000012?workspace=localworkspace)
  - where the skill we created,
    - the skill should live in this repo
    - AGENT: `notes-journal` in `skills/notes-journal/`
  - [@Note sync between checkouts](lody://session/00000000-0000-4000-8000-000000000013?workspace=localworkspace)
    - routing: build the topology graph
      - [x] AGENT: [@Build the routing graph](lody://session/00000000-0000-4000-8000-000000000014?workspace=localworkspace)
      - [x] AGENT: resolver now uses the **main resolver** for the zone

## Work item - skill install

- [@Install skills on each machine](lody://session/00000000-0000-4000-8000-000000000015?workspace=localworkspace)
  - `cursor-plugins-update.py` via `uv`
  - [x] AGENT: linked the skills; `uv run` **verified**

## Work item - remote desktop

- [@Headless desktop with Wayland and wayvnc](lody://session/00000000-0000-4000-8000-000000000016?workspace=localworkspace)
  - nested in a container
    - does the immutable desktop build a container image?
    - AGENT: image builds use containerfiles; [bootc docs](https://example.com/bootc)
  - headless wayland
  - wayvnc remote

## Work item - board kernel upgrade

- follow up: board kernel upgrade
  - [@Prepare 6.6 BTF kernel install](lody://session/00000000-0000-4000-8000-000000000017?workspace=localworkspace)
  - AGENT: **rebuilt** with `net_cls_act`, `cls_bpf`, `sch_ingress`; [build gates](nowledgemem://thread/00000000-0000-4000-8000-000000000022)
  - AGENT: `extlinux` lacks *auto-fallback*; rollback **staged**

## Work item - memory auto-capture

- revisit memory auto-capture policy later
