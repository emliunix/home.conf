#!/bin/sh
# Symlink every Pi extension in this directory into ~/.pi/agent/extensions/.
#
# Idempotent: skips links that already resolve here, and refuses to clobber
# a real file or a foreign symlink.

set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
dest=${PI_EXT_DEST:-"$HOME/.pi/agent/extensions"}

mkdir -p "$dest"

resolve_path() {
	target=$1
	dir=$(dirname -- "$target")
	base=$(basename -- "$target")
	resolved_dir=$(cd -P "$dir" 2>/dev/null && pwd) || return 1
	printf "%s/%s\n" "$resolved_dir" "$base"
}

link() {
	file=$1
	name=$(basename -- "$file")
	path=$dest/$name

	if [ -L "$path" ]; then
		have=$(readlink "$path")
		case "$have" in
			/*) ;;
			*) have="$(dirname -- "$path")/$have" ;;
		esac
		have_resolved=$(resolve_path "$have") || have_resolved=
		want_resolved=$(resolve_path "$file") || want_resolved=
		if [ -n "$have_resolved" ] && [ "$have_resolved" = "$want_resolved" ]; then
			echo "ok      $path -> $file"
			return 0
		fi
		echo "refuse  $path is a symlink to $(readlink "$path")" >&2
		return 1
	fi
	if [ -e "$path" ]; then
		echo "refuse  $path exists and is not a symlink" >&2
		return 1
	fi

	ln -s "$file" "$path"
	echo "linked  $path -> $file"
}

found=0
for file in "$root"/*.ts "$root"/*.js; do
	[ -f "$file" ] || continue
	found=1
	link "$file"
done

[ "$found" -eq 1 ] || {
	echo "no extensions found under $root" >&2
	exit 1
}
