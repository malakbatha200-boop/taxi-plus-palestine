import { collection, doc, limit, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { AppNotification } from '../types/domain';

export const notificationRepository = {
  subscribeToNotifications(recipientId: string, onData: (items: AppNotification[]) => void) {
    const q = query(
      collection(db, 'notifications'),
      where('recipientId', '==', recipientId),
      limit(25)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as AppNotification), id: d.id }))
          .sort((a, b) => {
            const aTime = (a.createdAt as any)?.seconds || 0;
            const bTime = (b.createdAt as any)?.seconds || 0;
            return bTime - aTime;
          });
        onData(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );
  },

  async markAsRead(notificationId: string) {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), {
        isRead: true,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
    }
  },
};
