import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../services/firebase';
import { useAuth } from '../contexts/AuthContext';
import { firebaseConnectionManager } from '../services/firebaseConnectionManager';
import { logSanitizedClientError } from '../utils/safeClientLog';

export interface Notification {
  id: string;
  userId: string;
  type: 'profile_incomplete' | 'general';
  title: string;
  message: string;
  isRead: boolean;
  createdAt: Date;
  data?: any;
}

export const useNotifications = (userId: string) => {
  const { user, profileLoaded } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId || !user || !profileLoaded) {
      setLoading(false);
      return;
    }


    const notificationsQuery = query(
      collection(db, 'notifications'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );

    const listenerKey = `notifications-${userId}`;
    
    const unsubscribe = onSnapshot(
      notificationsQuery,
      (snapshot) => {
        try {
          const notificationsData = snapshot.docs.map((doc) => {
            const data = doc.data();
            const type: Notification['type'] =
              data.type === 'profile_incomplete' ? 'profile_incomplete' : 'general';
            return {
              id: doc.id,
              userId: data.userId,
              type,
              title: data.title,
              message: data.message,
              isRead: data.isRead || false,
              createdAt: data.createdAt?.toDate() || new Date(),
              data: data.data,
            };
          });

          setNotifications(notificationsData.filter((item) => item.type !== 'profile_incomplete'));
          setError(null);
        } catch (err) {
          logSanitizedClientError('Notification processing failed', err);
          setError('Error al cargar las notificaciones');
        } finally {
          setLoading(false);
        }
      },
      (err) => {
        logSanitizedClientError('Notification listener failed', err);
        firebaseConnectionManager.handleConnectionError(listenerKey, err, () => {
          // Retry logic handled by connection manager
        });
        setError('Error en la conexión de notificaciones');
        setLoading(false);
      }
    );

    // Registrar el listener en el gestor de conexiones
    firebaseConnectionManager.registerListener(listenerKey, unsubscribe);

    return () => {
      firebaseConnectionManager.unregisterListener(listenerKey);
    };
  }, [userId, user, profileLoaded]);

  const markAsRead = async (notificationId: string) => {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), {
        isRead: true,
        readAt: serverTimestamp(),
      });
    } catch (error) {
      logSanitizedClientError('Notification read update failed', error);
    }
  };

  const markAllAsRead = async () => {
    try {
      const unreadNotifications = notifications.filter((n) => !n.isRead);
      const updatePromises = unreadNotifications.map((notification) =>
        updateDoc(doc(db, 'notifications', notification.id), {
          isRead: true,
          readAt: serverTimestamp(),
        })
      );
      await Promise.all(updatePromises);
    } catch (error) {
      logSanitizedClientError('Notification read-all update failed', error);
    }
  };

  const createNotification = async (notificationData: Omit<Notification, 'id' | 'createdAt'>) => {
    try {
      const docRef = await addDoc(collection(db, 'notifications'), {
        ...notificationData,
        createdAt: serverTimestamp(),
        isRead: false,
      });
      return docRef.id;
    } catch (error) {
      logSanitizedClientError('Notification create failed', error);
      throw error;
    }
  };

  const deleteNotification = async (notificationId: string) => {
    try {
      await deleteDoc(doc(db, 'notifications', notificationId));
    } catch (error) {
      logSanitizedClientError('Notification delete failed', error);
      throw error;
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return {
    notifications,
    loading,
    error,
    unreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    createNotification,
  };
};
