#!/bin/sh
# Sauvegardes de production (services backup-* de docker-compose.prod.yml).
#
#   backup.sh postgres|mongo|files          tourne en continu : une sauvegarde par jour à BACKUP_HOUR (UTC)
#   backup.sh postgres|mongo|files --now    une sauvegarde immédiate, puis sortie (avant une mise à jour)
#
# Fichiers écrits dans /backups/<type>/ (dossier ./backups de l'hôte), lisibles par root seulement.
# Rétention : BACKUP_RETENTION_DAYS (30 jours) pour les bases, FILES_BACKUP_RETENTION_DAYS (7 jours) pour les
# fichiers déposés, plus volumineux. Copiez ./backups hors du serveur : voir docs/DEPLOYMENT.md.
set -eu

kind="${1:?usage : backup.sh postgres|mongo|files [--now]}"
dir="/backups/$kind"
hour="${BACKUP_HOUR:-3}"
case "$kind" in
  files) retention="${FILES_BACKUP_RETENTION_DAYS:-7}" ;;
  *) retention="${BACKUP_RETENTION_DAYS:-30}" ;;
esac

umask 077
mkdir -p "$dir"

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) [$kind] $*"; }

run_backup() {
  ts="$(date -u +%Y%m%d-%H%M%S)"
  case "$kind" in
    postgres)
      file="$dir/capali-postgres-$ts.dump"
      pg_dump --format=custom --no-owner --file="$file.partial" || return 1
      ;;
    mongo)
      file="$dir/capali-mongo-$ts.archive.gz"
      mongodump --uri="$MONGO_URI" --gzip --archive="$file.partial" --quiet || return 1
      ;;
    files)
      file="$dir/capali-files-$ts.tar.gz"
      tar -C /data -czf "$file.partial" . || return 1
      ;;
    *)
      log "type inconnu : $kind"
      return 1
      ;;
  esac
  mv "$file.partial" "$file"
  find "$dir" -type f -name 'capali-*' ! -name '*.partial' -mtime +"$retention" -delete
  log "sauvegarde écrite : $(basename "$file") ($(du -h "$file" | cut -f1)), rétention $retention jours"
}

cleanup_partials() {
  find "$dir" -type f -name '*.partial' -delete
}

if [ "${2:-}" = "--now" ]; then
  cleanup_partials
  run_backup || { log "ÉCHEC de la sauvegarde"; exit 1; }
  exit 0
fi

log "sauvegarde quotidienne à $(printf %02d "$hour"):00 UTC"
while true; do
  now="$(date -u +%s)"
  next="$(date -u -d "$(date -u +%Y-%m-%d) $(printf %02d "$hour"):00:00" +%s)"
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  cleanup_partials
  run_backup || log "ÉCHEC de la sauvegarde (nouvel essai demain)"
done
