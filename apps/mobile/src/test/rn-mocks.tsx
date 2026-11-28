/**
 * Comprehensive React Native mock module for vitest.
 *
 * This file is imported in setupFiles so every test file gets the mocks
 * automatically. It stubs out react-native, react-native-paper, and
 * expo modules so components can render via react-test-renderer without
 * needing the native runtime.
 */
import { vi } from 'vitest'
import { Component, type ReactNode } from 'react'

/* ------------------------------------------------------------------ */
/*  react-native                                                       */
/* ------------------------------------------------------------------ */

function makePseudoComponent(displayName: string, style?: 'text' | 'pressable') {
  const C = (props: any) => {
    const children = props?.children
    if (style === 'text') {
      // Text-like: render children as-is so they appear in the tree
      return children ?? null
    }
    if (style === 'pressable') {
      // Pressable: expose onPress via props, render children
      return children ?? null
    }
    return children ?? null
  }
  C.displayName = displayName
  return C
}

const View = makePseudoComponent('View')
const Text = makePseudoComponent('Text', 'text')
const ScrollView = makePseudoComponent('ScrollView')
const Modal = (props: any) => (props.visible ? props.children : null)
const Pressable = makePseudoComponent('Pressable', 'pressable')
const KeyboardAvoidingView = makePseudoComponent('KeyboardAvoidingView')
const SafeAreaView = makePseudoComponent('SafeAreaView')
const TextInput = makePseudoComponent('TextInput', 'text')
const Image = makePseudoComponent('Image')
const ActivityIndicator = makePseudoComponent('ActivityIndicator')
const StatusBar = makePseudoComponent('StatusBar')

/** FlatList mock: renders data items via renderItem, plus empty/footer/header. */
function FlatList(props: any) {
  const {
    data,
    renderItem,
    keyExtractor,
    ListEmptyComponent,
    ListFooterComponent,
    ListHeaderComponent,
    children,
  } = props ?? {}
  const items = Array.isArray(data) ? data : []
  const rendered = items.map((item: any, index: number) => {
    return renderItem ? renderItem({ item, index }) : null
  })
  const footer = ListFooterComponent
    ? (typeof ListFooterComponent === 'function' ? <ListFooterComponent /> : ListFooterComponent)
    : null
  const header = ListHeaderComponent
    ? (typeof ListHeaderComponent === 'function' ? <ListHeaderComponent /> : ListHeaderComponent)
    : null
  const empty = items.length === 0 && ListEmptyComponent
    ? (typeof ListEmptyComponent === 'function' ? <ListEmptyComponent /> : ListEmptyComponent)
    : null
  return (
    <View>
      {header}
      {rendered}
      {empty}
      {footer}
      {children}
    </View>
  )
}
FlatList.displayName = 'FlatList'

const StyleSheet = {
  create: function <T extends Record<string, any>>(styles: T): T { return styles },
  flatten: (styles: any) => (Array.isArray(styles) ? Object.assign({}, ...styles) : styles),
}

const Platform = {
  OS: 'ios' as const,
  select: function <T>(obj: Record<string, T>): T { return obj.ios ?? obj.default ?? obj.android! },
  Version: 123,
}

const Alert = {
  alert: vi.fn(),
}

const Keyboard = {
  dismiss: vi.fn(),
  addListener: vi.fn(() => ({ remove: vi.fn() })),
  removeAllListeners: vi.fn(),
}

const Animated = {
  Value: class { },
  timing: vi.fn(),
  spring: vi.fn(),
  decay: vi.fn(),
  loop: vi.fn(() => ({ start: vi.fn() })),
  sequence: vi.fn(),
  parallel: vi.fn(),
  createAnimatedComponent: (C: any) => C,
}

const PanResponder = {
  create: vi.fn(() => ({ panHandlers: {} })),
}

const Dimensions = {
  get: vi.fn(() => ({ width: 375, height: 812, scale: 1, fontScale: 1 })),
  addEventListener: vi.fn(() => ({ remove: vi.fn() })),
}

const AppState = {
  currentState: 'active',
  addEventListener: vi.fn(() => ({ remove: vi.fn() })),
}

const Linking = {
  openURL: vi.fn(),
  canOpenURL: vi.fn(async () => true),
}

const NativeModules = {}

vi.mock('react-native', () => ({
  View,
  Text,
  ScrollView,
  FlatList,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  SafeAreaView,
  TextInput,
  Image,
  ActivityIndicator,
  StatusBar,
  StyleSheet,
  Platform,
  Alert,
  Keyboard,
  Animated,
  PanResponder,
  Dimensions,
  AppState,
  Linking,
  NativeModules,
  default: {
    View,
    Text,
    ScrollView,
    FlatList,
    Modal,
    Pressable,
    KeyboardAvoidingView,
    SafeAreaView,
    TextInput,
    Image,
    ActivityIndicator,
    StatusBar,
    StyleSheet,
    Platform,
    Alert,
    Keyboard,
    Animated,
    PanResponder,
    Dimensions,
    AppState,
    Linking,
  },
}))

/* ------------------------------------------------------------------ */
/*  react-native-vector-icons                                          */
/* ------------------------------------------------------------------ */

vi.mock('react-native-vector-icons/MaterialCommunityIcons', () => ({
  default: makePseudoComponent('MaterialCommunityIcons'),
}))

vi.mock('react-native-vector-icons/Ionicons', () => ({
  default: makePseudoComponent('Ionicons'),
}))

/* ------------------------------------------------------------------ */
/*  react-native-paper                                                 */
/* ------------------------------------------------------------------ */

const paperComponents: Record<string, any> = {
  Provider: ({ children }: any) => children,
  Text: makePseudoComponent('Text', 'text'),
  Button: makePseudoComponent('Button', 'pressable'),
  TextInput: makePseudoComponent('TextInput', 'text'),
  Card: makePseudoComponent('Card'),
  CardContent: makePseudoComponent('Card.Content'),
  CardActions: makePseudoComponent('Card.Actions'),
  Title: makePseudoComponent('Title', 'text'),
  Paragraph: makePseudoComponent('Paragraph', 'text'),
  Chip: makePseudoComponent('Chip', 'pressable'),
  IconButton: makePseudoComponent('IconButton', 'pressable'),
  Snackbar: (props: any) => (props.visible ? props.children : null),
  Portal: ({ children }: any) => children,
  Modal: (props: any) => (props.visible ? props.children : null),
  Surface: makePseudoComponent('Surface'),
  Divider: makePseudoComponent('Divider'),
  Searchbar: makePseudoComponent('Searchbar', 'text'),
  ListSection: makePseudoComponent('List.Section'),
  ListItem: makePseudoComponent('List.Item'),
  FAB: makePseudoComponent('FAB', 'pressable'),
  Avatar: makePseudoComponent('Avatar'),
  Badge: makePseudoComponent('Badge'),
  ToggleButton: makePseudoComponent('ToggleButton'),
  ProgressBar: makePseudoComponent('ProgressBar'),
  ActivityIndicator: makePseudoComponent('ActivityIndicator'),
  Banner: makePseudoComponent('Banner'),
  Dialog: makePseudoComponent('Dialog'),
  useTheme: () => ({
    colors: {
      primary: '#0CA678',
      background: '#ffffff',
      surface: '#ffffff',
      text: '#000000',
      error: '#F44336',
      onSurface: '#000000',
      onSurfaceVariant: '#666666',
    },
    dark: false,
  }),
}

// Provide both named and nested exports (e.g. Card.Content, Card.Actions)
vi.mock('react-native-paper', () => {
  const Card = makePseudoComponent('Card')
  ;(Card as any).Content = makePseudoComponent('Card.Content')
  ;(Card as any).Actions = makePseudoComponent('Card.Actions')
  ;(Card as any).Title = makePseudoComponent('Card.Title')
  ;(Card as any).Cover = makePseudoComponent('Card.Cover')

  const List = {
    Section: makePseudoComponent('List.Section'),
    Item: makePseudoComponent('List.Item'),
    Icon: makePseudoComponent('List.Icon'),
  }

  const TextInput = makePseudoComponent('TextInput', 'text')
  ;(TextInput as any).Icon = makePseudoComponent('TextInput.Icon', 'pressable')

  const result: Record<string, any> = {
    ...paperComponents,
    Card,
    List,
    TextInput,
  }
  result.default = result
  return result
})

/* ------------------------------------------------------------------ */
/*  expo modules                                                       */
/* ------------------------------------------------------------------ */

vi.mock('expo-router', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    navigate: vi.fn(),
  }),
  usePathname: () => '/',
  useSearchParams: () => ({}),
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  Link: makePseudoComponent('Link', 'pressable'),
  Stack: { Screen: makePseudoComponent('Stack.Screen') },
  Tabs: { Screen: makePseudoComponent('Tabs.Screen') },
}))

vi.mock('expo-haptics', () => ({
  impactAsync: vi.fn(async () => {}),
  notificationAsync: vi.fn(async () => {}),
  selectionAsync: vi.fn(async () => {}),
  ImpactFeedbackStyle: { Light: 'Light', Medium: 'Medium', Heavy: 'Heavy' },
  NotificationFeedbackType: { Success: 'Success', Warning: 'Warning', Error: 'Error' },
}))

vi.mock('expo-status-bar', () => ({
  StatusBar: makePseudoComponent('StatusBar'),
}))

vi.mock('expo-constants', () => ({
  default: { expoConfig: { name: 'Apotheca', version: '1.0.0' } },
}))

/* ------------------------------------------------------------------ */
/*  @react-native-community/datetimepicker                             */
/* ------------------------------------------------------------------ */

vi.mock('@react-native-community/datetimepicker', () => ({
  default: makePseudoComponent('DateTimePicker'),
}))

/* ------------------------------------------------------------------ */
/*  Async storage already mocked in setup                              */
/* ------------------------------------------------------------------ */

export {}
