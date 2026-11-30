import { Snackbar } from 'react-native-paper';
import { BrandColors } from '@/constants/theme';
import type { Toast } from '@/hooks/use-toast';

interface ToastSnackbarProps {
  readonly toast: Toast | null;
  readonly onDismiss: () => void;
}

export function ToastSnackbar({ toast, onDismiss }: ToastSnackbarProps) {
  const bgColor = toast?.type === 'error'
    ? BrandColors.danger
    : BrandColors.primary;
  const bgColorInfo = toast?.type === 'info' ? '#333333' : bgColor;

  return (
    <Snackbar
      visible={toast !== null}
      onDismiss={onDismiss}
      duration={3000}
      style={{ backgroundColor: bgColorInfo }}
    >
      {toast?.message ?? ''}
    </Snackbar>
  );
}
