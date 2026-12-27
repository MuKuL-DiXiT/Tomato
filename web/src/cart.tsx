import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CITY_ZONES } from './city';
import type { LatLng, Restaurant } from './types';

export interface CartLine {
  id: string;
  name: string;
  price: number;
  quantity: number;
}

interface CartState {
  restaurantId: string;
  restaurantName: string;
  lines: CartLine[];
  drop: LatLng;
  address: string;
}

const KEY = 'tomato.cart';

function read(): CartState {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as CartState;
  } catch {
    // ignore
  }
  return {
    restaurantId: '',
    restaurantName: '',
    lines: [],
    drop: CITY_ZONES[1]!.location,
    address: 'Indiranagar 100ft Rd, Bengaluru',
  };
}

interface PendingSwitch {
  restaurant: Restaurant;
  item: { id: string; name: string; price: number };
}

interface CartContextValue {
  cart: CartState;
  total: number;
  itemCount: number;
  pendingSwitch: PendingSwitch | null;
  undoLine: CartLine | null;
  setLocation: (drop: LatLng, address: string) => void;
  addItem: (restaurant: Restaurant, item: { id: string; name: string; price: number }) => void;
  setQuantity: (itemId: string, quantity: number) => void;
  undoRemove: () => void;
  confirmSwitch: () => void;
  cancelSwitch: () => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartState>(read);
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch | null>(null);
  const [undoLine, setUndoLine] = useState<CartLine | null>(null);
  const undoTimer = useRef<number | null>(null);

  const save = useCallback((updater: (prev: CartState) => CartState) => {
    setCart((prev) => {
      const next = updater(prev);
      sessionStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const setLocation = useCallback(
    (drop: LatLng, address: string) => save((prev) => ({ ...prev, drop, address })),
    [save],
  );

  const addItem = useCallback(
    (restaurant: Restaurant, item: { id: string; name: string; price: number }) => {
      if (cart.lines.length > 0 && cart.restaurantId && cart.restaurantId !== restaurant.id) {
        setPendingSwitch({ restaurant, item });
        return;
      }
      save((prev) => {
        const existing = prev.lines.find((l) => l.id === item.id);
        const lines = existing
          ? prev.lines.map((l) => (l.id === item.id ? { ...l, quantity: l.quantity + 1 } : l))
          : [...prev.lines, { id: item.id, name: item.name, price: item.price, quantity: 1 }];
        return {
          ...prev,
          restaurantId: restaurant.id,
          restaurantName: restaurant.name,
          lines,
        };
      });
    },
    [cart.lines.length, cart.restaurantId, save],
  );

  const setQuantity = useCallback(
    (itemId: string, quantity: number) => {
      const current = cart.lines.find((l) => l.id === itemId);
      if (quantity <= 0 && current) {
        setUndoLine(current);
        if (undoTimer.current) window.clearTimeout(undoTimer.current);
        undoTimer.current = window.setTimeout(() => setUndoLine(null), 5_000);
      }
      save((prev) => {
        const lines =
          quantity <= 0
            ? prev.lines.filter((l) => l.id !== itemId)
            : prev.lines.map((l) => (l.id === itemId ? { ...l, quantity } : l));
        return {
          ...prev,
          lines,
          ...(lines.length === 0 ? { restaurantId: '', restaurantName: '' } : {}),
        };
      });
    },
    [cart.lines, save],
  );

  const undoRemove = useCallback(() => {
    if (!undoLine) return;
    const restored = undoLine;
    setUndoLine(null);
    if (undoTimer.current) window.clearTimeout(undoTimer.current);
    save((prev) => ({
      ...prev,
      lines: [...prev.lines.filter((l) => l.id !== restored.id), restored],
    }));
  }, [save, undoLine]);

  const confirmSwitch = useCallback(() => {
    if (!pendingSwitch) return;
    const { restaurant, item } = pendingSwitch;
    setPendingSwitch(null);
    save((prev) => ({
      ...prev,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      lines: [{ id: item.id, name: item.name, price: item.price, quantity: 1 }],
    }));
  }, [pendingSwitch, save]);

  const cancelSwitch = useCallback(() => setPendingSwitch(null), []);

  const clearCart = useCallback(() => {
    setUndoLine(null);
    save((prev) => ({ ...prev, restaurantId: '', restaurantName: '', lines: [] }));
  }, [save]);

  const total = useMemo(
    () => cart.lines.reduce((sum, l) => sum + l.price * l.quantity, 0),
    [cart.lines],
  );
  const itemCount = useMemo(() => cart.lines.reduce((sum, l) => sum + l.quantity, 0), [cart.lines]);

  return (
    <CartContext.Provider
      value={{
        cart,
        total,
        itemCount,
        pendingSwitch,
        undoLine,
        setLocation,
        addItem,
        setQuantity,
        undoRemove,
        confirmSwitch,
        cancelSwitch,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be inside CartProvider');
  return ctx;
}
