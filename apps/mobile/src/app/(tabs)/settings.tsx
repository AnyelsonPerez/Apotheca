import { useEffect, useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { Card, Text as PaperText, TextInput, Button } from 'react-native-paper';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { apiFetch, getApiUrl, setApiUrl } from '@/api/client';
import type { Setting } from '@/api/types';
import { useToast } from '@/hooks/use-toast';
import { ToastSnackbar } from '@/components/ToastSnackbar';
import { ErrorView } from '@/components/ErrorView';
import { BrandColors } from '@/constants/theme';

const labels: Record<string, string> = {
  expiry_warning_days: 'Días de aviso de caducidad',
  depletion_threshold_days: 'Días de aviso de agotamiento',
  ntfy_topic: 'Topic de ntfy',
  ntfy_url: 'URL de ntfy',
};

const NUMERIC_KEYS = new Set(['expiry_warning_days', 'depletion_threshold_days']);

export default function SettingsScreen() {
  const qc = useQueryClient();
  const { data: settings, isLoading, isError, refetch } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<Setting[]>('/settings'),
  });

  const [values, setValues] = useState<Record<string, string>>({});
  const [apiUrl, setApiUrlState] = useState('');
  const [apiUrlError, setApiUrlError] = useState('');
  const [checkingUrl, setCheckingUrl] = useState(false);
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const { toast, show, hide } = useToast();
  const settingsKey = settings?.map((s) => `${s.key}:${s.value}`).join('|') ?? '';

  useEffect(() => {
    getApiUrl().then(setApiUrlState);
  }, []);

  const saveApiUrl = async () => {
    setApiUrlError('');
    setCheckingUrl(true);
    try {
      await setApiUrl(apiUrl);
      const base = await getApiUrl();
      const res = await fetch(`${base}/health`);
      if (!res.ok) throw new Error('El servidor respondió con error');
      const data = await res.json();
      if (data.status !== 'ok') throw new Error('El servidor no está sano');
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      show('URL guardada y verificada correctamente');
      qc.invalidateQueries();
    } catch (err) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setApiUrlError(String(err instanceof Error ? err.message : err));
      show('Error al conectar con el servidor', 'error');
    } finally {
      setCheckingUrl(false);
    }
  };

  useEffect(() => {
    if (settings) {
      const map: Record<string, string> = {};
      settings.forEach((s) => { map[s.key] = s.value; });
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setValues(map);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsKey]);

  const updateMutation = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) =>
      apiFetch<Setting>(`/settings/${key}`, {
        method: 'PUT',
        body: JSON.stringify({ value }),
      }),
    onSuccess: async () => {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      qc.invalidateQueries({ queryKey: ['settings'] });
      show('Configuración guardada');
      setUpdatingKey(null);
    },
    onError: async (err) => {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      show(String(err.message), 'error');
      setUpdatingKey(null);
    },
  });

  const handleSaveSetting = (key: string, value: string) => {
    if (NUMERIC_KEYS.has(key) && value !== '' && !/^\d+$/.test(value)) {
      show('El valor debe ser un número entero', 'error');
      return;
    }
    setUpdatingKey(key);
    updateMutation.mutate({ key, value });
  };

  return (
    <>
      <ScrollView style={styles.container}>
        <Card style={styles.card}>
          <Card.Content>
            <PaperText variant="titleLarge">URL de la API</PaperText>
            <TextInput
              label="URL del servidor (http://IP_O_HOST)"
              value={apiUrl}
              onChangeText={(t) => { setApiUrlState(t); setApiUrlError(''); }}
              mode="outlined"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              error={!!apiUrlError}
              style={styles.input}
            />
            <Button
              mode="contained"
              buttonColor={BrandColors.primary}
              onPress={saveApiUrl}
              loading={checkingUrl}
              disabled={!apiUrl.trim()}
              style={styles.input}
            >
              Guardar y verificar URL
            </Button>

            {apiUrlError.length > 0 && (
              <PaperText variant="bodyMedium" style={styles.error}>{apiUrlError}</PaperText>
            )}

            <PaperText variant="bodyMedium" style={styles.help}>
              Introduce solo la IP o dominio de tu servidor (ej: http://192.168.50.8).
              La app añade /api automáticamente y verifica la conexión.
            </PaperText>
          </Card.Content>
        </Card>

        <Card style={styles.card}>
          <Card.Content>
            <PaperText variant="titleLarge">Ajustes</PaperText>
            {isLoading && <PaperText variant="bodyMedium" style={styles.loading}>Cargando…</PaperText>}
            {isError && !settings && (
              <ErrorView message="No se pudieron cargar los ajustes" onRetry={() => refetch()} />
            )}
            {settings?.map((s) => {
              const isNumeric = NUMERIC_KEYS.has(s.key);
              const valueInvalid = isNumeric && values[s.key] !== '' && values[s.key] !== undefined && !/^\d+$/.test(values[s.key] ?? '');
              return (
                <View key={s.key} style={styles.row}>
                  <TextInput
                    label={labels[s.key] ?? s.key}
                    value={values[s.key] ?? ''}
                    onChangeText={(text) => setValues({ ...values, [s.key]: text })}
                    mode="outlined"
                    keyboardType={isNumeric ? 'numeric' : 'default'}
                    error={valueInvalid}
                    style={styles.input}
                  />
                  <Button
                    mode="contained"
                    buttonColor={BrandColors.primary}
                    onPress={() => handleSaveSetting(s.key, values[s.key] ?? '')}
                    loading={updatingKey === s.key}
                    disabled={valueInvalid}
                  >
                    Guardar
                  </Button>
                </View>
              );
            })}
          </Card.Content>
        </Card>
      </ScrollView>
      <ToastSnackbar toast={toast} onDismiss={hide} />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  card: { marginBottom: 12 },
  row: { marginBottom: 12 },
  input: { marginBottom: 8 },
  error: { color: BrandColors.danger, marginTop: 4 },
  help: { textAlign: 'center', opacity: 0.5, fontSize: 12, marginTop: 16 },
  loading: { textAlign: 'center', opacity: 0.5, paddingVertical: 16 },
});
