#!/usr/bin/env bash
# install-extension.sh - the stategate extension as an installed, declared package of the agent home.
#
#   ./install-extension.sh [--agent-dir=<dir>] [--repo-dir=<dir>] [--pi=<program>] [--check] [--force] [--help]
#
# What it promises:
#   * the package directory it writes is <agent-dir>/packages/pi-stategate, holding the manifest and the unit's
#     source files - the same bytes this checkout ships, so an installed copy can be checked against its source and
#     loaded on its own, and a measure taken on it is taken from files this installer wrote;
#   * .installed-record holds `installedPath<TAB>sha256<TAB>sourcePath` for every file this installer wrote, so a
#     session that finds a defect in an installed copy knows the checkout the fix belongs to;
#   * the harness is asked to declare the installed package, and a declaration resolving to this checkout is
#     removed - a machine that loads the checkout has no installed copy to check, retire, or update;
#   * --check answers installed / differs / missing and declared / not declared, writes nothing, and exits non-zero
#     when a copy differs, is missing, is undeclared, or still resolves to this checkout;
#   * an install over an edited copy is refused without --force, and with it the shipped bytes win;
#   * the codemode settings the door stands under are kept in step by install-settings.mjs - codemode.mode and the
#     built-in door entry - and this installer writes no rule lines: the machine's rules are the workbench's and
#     the reader's to write;
#   * a file this installer wrote and this run no longer ships is retired by name; a file it never wrote is kept
#     and named as not its own.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENT_DIR="${PI_CONFIG_DIR:-$HOME/.pi/agent}"
REPO_DIR="${HERE}"
PI_BIN="pi"
PACKAGE_NAME="pi-stategate"
CHECK=0
FORCE=0

usage() { sed -n "2,24p" "${BASH_SOURCE[0]}" | sed "s/^# \{0,1\}//"; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --agent-dir) [[ $# -ge 2 ]] || { printf "ERROR: --agent-dir needs a value\n" >&2; exit 2; }; AGENT_DIR="$2"; shift 2 ;;
    --agent-dir=*) AGENT_DIR="${1#--agent-dir=}"; shift ;;
    --repo-dir) [[ $# -ge 2 ]] || { printf "ERROR: --repo-dir needs a value\n" >&2; exit 2; }; REPO_DIR="$2"; shift 2 ;;
    --repo-dir=*) REPO_DIR="${1#--repo-dir=}"; shift ;;
    --pi) [[ $# -ge 2 ]] || { printf "ERROR: --pi needs a value\n" >&2; exit 2; }; PI_BIN="$2"; shift 2 ;;
    --pi=*) PI_BIN="${1#--pi=}"; shift ;;
    --check) CHECK=1; shift ;;
    --force) FORCE=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) printf "ERROR: unknown argument: %s\n" "$1" >&2; usage >&2; exit 2 ;;
  esac
done

PKG="${AGENT_DIR}/packages/${PACKAGE_NAME}"
RECORD="${PKG}/.installed-record"
MANIFEST_NAME="$(sed -n 's/.*"name": "\([^"]*\)".*/\1/p' "${REPO_DIR}/package.json" | head -1)"
# The npm name may carry a scope (@brom95/pi-stategate); the package directory this installer writes is the
# unscoped basename, so the check compares the basename, not the full scoped name.
MANIFEST_BASENAME="${MANIFEST_NAME#@*/}"
if [[ "${MANIFEST_BASENAME}" != "${PACKAGE_NAME}" ]]; then
  printf "ERROR: %s declares the package name %s, and this installer writes %s\n" "${REPO_DIR}/package.json" "${MANIFEST_NAME:-nothing}" "${PACKAGE_NAME}" >&2
  exit 1
fi

# What this checkout ships into the package: the manifest and the unit's source files the entry point loads,
# together with the whole runtime under units/stategate/repl/ - the same bytes this checkout ships, the child
# process the runtime spawns sitting beside the module that spawns it. No rules text is shipped - the machine's
# rules are the workbench's and the reader's to write - and no skills are declared.
# A file not named here is not this installer's to install, and a recorded destination not named here is a
# leftover of an older run.
collect_shipped() {
  local out=(package.json units/stategate/index.ts units/stategate/discovery.ts units/stategate/unit-support-core.js units/stategate/cell-options.js units/stategate/declaration-carrier.js units/stategate/teaching.js)
  if [[ -d "${REPO_DIR}/units/stategate/repl" ]]; then
    while IFS= read -r rel; do out+=("units/stategate/repl/${rel#./}"); done < <(cd "${REPO_DIR}/units/stategate/repl" && find . -type f | sort)
  fi
  printf '%s\n' "${out[@]}"
}
mapfile -t SHIPPED < <(collect_shipped)

sha_of() { sha256sum "$1" | cut -d' ' -f1; }

record_note() {
  local dest="$1" src="$2"
  local tmp="${RECORD}.tmp.$$"
  if [[ -f "${RECORD}" ]]; then
    awk -F'\t' -v d="${dest}" '$1 != d' "${RECORD}" > "${tmp}"
  else
    : > "${tmp}"
  fi
  printf '%s\t%s\t%s\n' "${dest}" "$(sha_of "${dest}")" "${src}" >> "${tmp}"
  mv "${tmp}" "${RECORD}"
}

# pi list prints the source it declared and the directory it resolves to under it. pi remove rejects the printed
# relative source and accepts the resolved directory, so the resolved directory is what this installer hands it.
declared_checkout_of() {
  local want="$1"
  while IFS= read -r line; do
    if [[ "${line}" == "    "* ]]; then
      local resolved="${line#    }"
      if [[ "${resolved}" == "${want}"* ]]; then printf '%s\n' "${resolved}"; return 0; fi
    fi
  done < <("${PI_BIN}" list 2>/dev/null || true)
  return 1
}

declares_checkout_now() { "${PI_BIN}" list 2>/dev/null | grep -q "${REPO_DIR}"; }

declares_pkg=0
if "${PI_BIN}" list 2>/dev/null | grep -q "${PKG}"; then declares_pkg=1; fi

if [[ "${CHECK}" == 1 ]]; then
  bad=0
  for rel in "${SHIPPED[@]}"; do
    src="${REPO_DIR}/${rel}"; dest="${PKG}/${rel}"
    if [[ ! -e "${dest}" ]]; then printf '%-9s %s\n' "missing" "${dest}"; bad=1; continue; fi
    if cmp -s "${src}" "${dest}"; then printf '%-9s %s\n' "installed" "${dest}"
    else printf '%-9s %s  (not the bytes this checkout ships)\n' "differs" "${dest}"; bad=1; fi
  done
  if [[ "${declares_pkg}" == 1 ]]; then printf '%-9s %s\n' "declared" "${PKG}"; else printf '%-9s %s\n' "not declared" "${PKG}"; bad=1; fi
  if declares_checkout_now; then printf '%-9s %s  (the machine still declares this checkout)\n' "checkout" "${REPO_DIR}"; bad=1; fi
  settings_check="$(node "${REPO_DIR}/install-settings.mjs" --agent-dir "${AGENT_DIR}" --check || true)"
  printf '%s\n' "${settings_check}"
  case "${settings_check}" in
    *"settings wrong"*|*"not readable json"*) bad=1 ;;
  esac
  exit "${bad}"
fi

for rel in "${SHIPPED[@]}"; do
  src="${REPO_DIR}/${rel}"; dest="${PKG}/${rel}"
  if [[ ! -f "${src}" ]]; then printf "ERROR: this checkout declares %s and does not hold it\n" "${rel}" >&2; exit 1; fi
  if [[ -e "${dest}" ]] && ! cmp -s "${src}" "${dest}"; then
    if [[ "${FORCE}" == 1 ]]; then
      printf '%-9s %s  (the installed bytes were replaced with what this checkout ships)\n' "differs" "${dest}"
    else
      printf '%-9s %s  (not the bytes this checkout ships; --force installs them, this run writes nothing)\n' "differs" "${dest}" >&2
      exit 1
    fi
  fi
  mkdir -p "$(dirname "${dest}")"
  cp "${src}" "${dest}"
  record_note "${dest}" "${src}"
  printf '%-9s %s  (from %s)\n' "installed" "${dest}" "${src}"
done

shipped_holds() { local want="$1"; for rel in "${SHIPPED[@]}"; do [[ "${PKG}/${rel}" == "${want}" ]] && return 0; done; return 1; }
if [[ -f "${RECORD}" ]]; then
  while IFS=$'\t' read -r dest _sha _src; do
    [[ -z "${dest}" ]] && continue
    [[ "${dest}" == "${PKG}/"* ]] || continue
    if shipped_holds "${dest}"; then continue; fi
    if [[ -e "${dest}" ]]; then
      rm "${dest}"
      printf '%-9s %s  (this installer wrote it, this run does not ship it)\n' "retired" "${dest}"
    fi
    tmp="${RECORD}.tmp.$$"; awk -F'\t' -v d="${dest}" '$1 != d' "${RECORD}" > "${tmp}"; mv "${tmp}" "${RECORD}"
  done < "${RECORD}"
fi

# An empty directory under the installed copy is the shell of a retired name, and the installer removes it. find
# walks with -depth, so a directory emptied by this pass is visited after its empty children are gone.
find "${PKG}" -mindepth 1 -depth -type d -empty -print -delete | while IFS= read -r empty_dir; do
  printf '%-9s %s  (empty after its retired names left)\n' "retired" "${empty_dir}"
done

for dir_in_units in units; do
  [[ -d "${PKG}/${dir_in_units}" ]] || continue
  while IFS= read -r file; do
    grep -qF "${file}" "${RECORD}" 2>/dev/null && continue
    printf '%-9s %s  (no record line claims it, so this installer leaves it standing)\n' "kept" "${file}"
  done < <(find "${PKG}/${dir_in_units}" -type f | sort)
done

old="$(declared_checkout_of "${REPO_DIR}" || true)"
if [[ -n "${old}" ]]; then
  "${PI_BIN}" remove "${old}" >/dev/null 2>&1 || true
  if declares_checkout_now; then
    printf '%-9s %s  (the harness still resolves a declaration to this checkout; the removal did not take)\n' "declaration:" "still declared ${old}" >&2
    exit 1
  fi
  printf '%-9s %s  (the harness now loads the installed package instead)\n' "declaration:" "removed ${old}"
fi
if [[ "${declares_pkg}" == 1 ]]; then
  printf '%-9s %s  (the harness already names it)\n' "declaration:" "declared ${PKG}"
else
  "${PI_BIN}" install "${PKG}" >/dev/null 2>&1 || true
  printf '%-9s %s\n' "declaration:" "declared ${PKG}"
fi

# The codemode settings the door stands under, kept in step by install-settings.mjs. The step writes only what is
# missing or stands wrong and says its counts; a setting the reader wrote stands untouched. This installer writes
# no rule lines - the machine's rules are the workbench's and the reader's to write.
settings_out="$(node "${REPO_DIR}/install-settings.mjs" --agent-dir "${AGENT_DIR}" || true)"
printf '%s\n' "${settings_out}"
case "${settings_out}" in
  *"not readable json"*)
    printf 'ERROR: the settings step wrote nothing (%s)\n' "${AGENT_DIR}/settings.json" >&2
    exit 1
    ;;
esac

printf 'package: %s\nrecord: %s\n' "${PKG}" "${RECORD}"
