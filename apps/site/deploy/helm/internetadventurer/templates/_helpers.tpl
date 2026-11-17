{{- define "ia.name" -}}internetadventurer{{- end -}}
{{- define "ia.labels" -}}
app.kubernetes.io/name: {{ include "ia.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Values.image.tag | quote }}
{{- end -}}
{{- define "ia.env" -}}
- { name: BETTER_AUTH_URL, value: {{ .Values.siteUrl | quote }} }
- { name: OWNER_EMAIL, value: {{ .Values.ownerEmail | quote }} }
- { name: QUEUE_MODE, value: local }
{{- end -}}
