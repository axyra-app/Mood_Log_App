import {
  User as FirebaseUser,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  type UserCredential,
  signOut,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, type DocumentData } from 'firebase/firestore';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { saveAdultEligibility } from '../services/ageEligibilityService';
import { analyticsEvents, hasCurrentAnalyticsConsent, setAnalyticsConsent } from '../services/analytics';
import { auth, db, useGoogleRedirectForLogin } from '../services/firebase';
import { recordCurrentLegalAcceptance } from '../services/legalAcceptanceService';
import { ADULT_ELIGIBILITY_VERSION } from '../utils/legalVersions';
import { hasCurrentLegalAcceptanceMarker } from '../utils/legalAcceptanceMarker';
import { hasCurrentAdultEligibilityMarker } from '../utils/adultEligibility';
import { logSanitizedClientError } from '../utils/safeClientLog';
import { consumeGoogleRedirect, clearGoogleRedirect, markGoogleRedirect } from '../utils/googleRedirect';
import { getAuthErrorMessage, getGoogleSignInErrorMessage, getRegistrationErrorMessage } from '../utils/errorMessages';

interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: 'user';
  createdAt?: any;
  authCreatedAt?: string;
  updatedAt?: any;
  firstName?: string;
  lastName?: string;
  phone?: string;
  photoURL?: string;
  adultEligibility?: {
    isAdult: true;
    version: string;
    attestedAt: any;
  };
}

// Publish only the profile for the Firebase identity that owns it.
const toSessionUser = (firebaseUser: FirebaseUser, profile: DocumentData): User => ({
  uid: firebaseUser.uid,
  authCreatedAt: firebaseUser.metadata.creationTime,
  email: firebaseUser.email,
  displayName: profile.displayName || firebaseUser.displayName || null,
  role: 'user',
  createdAt: profile.createdAt,
  updatedAt: profile.updatedAt,
  phone: profile.phone,
  firstName: profile.firstName,
  lastName: profile.lastName,
  adultEligibility: profile.adultEligibility,
});

export const hasCurrentAdultEligibility = (user: User | null): boolean =>
  hasCurrentAdultEligibilityMarker(user?.adultEligibility);

interface AuthContextType {
  user: User | null;
  loading: boolean;
  profileLoaded: boolean;
  googleRedirectError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    confirmedAdult: boolean,
    acceptedLegalDocuments: boolean,
  ) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signUpWithGoogle: (confirmedAdult: boolean, acceptedLegalDocuments: boolean) => Promise<void>;
  retryLegalAcceptance: () => Promise<void>;
  confirmAdultEligibility: (confirmedAdult: boolean) => Promise<void>;
  logout: () => Promise<void>;
  updateUserProfile: (displayName: string) => Promise<void>;
}

let googleRedirectResult: Promise<UserCredential | null> | undefined;

function resumeGoogleLogin(): Promise<UserCredential | null> | undefined {
  if (!useGoogleRedirectForLogin || window.location.pathname !== '/login') return;
  try {
    if (consumeGoogleRedirect(window.sessionStorage)) {
      googleRedirectResult = getRedirectResult(auth, browserPopupRedirectResolver);
    }
  } catch { return; }
  return googleRedirectResult;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const getSafeAuthErrorCode = (error: unknown): string => {
  if (!error || typeof error !== 'object' || !('code' in error)) return 'unknown';
  const code = error.code;
  return typeof code === 'string' && /^auth\/[a-z-]+$/.test(code) ? code : 'unknown';
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

interface AuthProviderProps {
  children: React.ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const googleRegistrationInProgress = useRef(false);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [googleRedirectError, setGoogleRedirectError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const pending = resumeGoogleLogin();
    if (pending) {
      pending.then((result) => {
        if (active && !result && !auth.currentUser) {
          setGoogleRedirectError('El acceso con Google no se completó. Intenta de nuevo o entra desde Safari.');
        }
      }).catch((error) => {
        if (active) {
          logSanitizedClientError('Google redirect sign-in failed', error);
          const code = getSafeAuthErrorCode(error);
          setGoogleRedirectError(code === 'auth/account-exists-with-different-credential' || code === 'auth/email-already-in-use'
            ? getGoogleSignInErrorMessage(error)
            : 'No se pudo completar el acceso con Google. Puedes reintentar o abrir Mood Log en Safari.');
        }
      });
    }
    return () => { active = false; };
  }, []);
  const [forceLoadingFalse, setForceLoadingFalse] = useState(false);

  // Timeout de seguridad para forzar loading = false
  useEffect(() => {
    const timer = setTimeout(() => {
      setForceLoadingFalse(true);
    }, 8000); // 8 segundos

    return () => clearTimeout(timer);
  }, []);


  useEffect(() => {
    let isMounted = true;
    let authRevision = 0;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser: FirebaseUser | null) => {
      const currentRevision = ++authRevision;
      const isGoogleSignIn = firebaseUser?.providerData.some(({ providerId }) => providerId === 'google.com');
      // Never carry a previous account's choice across an auth transition.
      void setAnalyticsConsent(false);
      
      if (!isMounted) {
        return;
      }

      setLoading(true);
      setProfileLoaded(false);
      setUser(null);

      // The explicit Google registration owns profile creation and legal acceptance.
      // This listener can fire before either write; never publish that partial profile.
      if (isGoogleSignIn && googleRegistrationInProgress.current) return;

      try {
        if (firebaseUser) {
          try {
            // Intentar cargar el perfil del usuario desde Firestore
            const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));

            if (!isMounted || currentRevision !== authRevision) return;
            if (userDoc.exists()) {
              const userData = userDoc.data();
              if (
                isMounted
                && currentRevision === authRevision
                && hasCurrentLegalAcceptanceMarker(userData.legalAcceptance)
                && hasCurrentAnalyticsConsent(userData.settings)
              ) {
                void setAnalyticsConsent(true);
              }
              setUser(toSessionUser(firebaseUser, userData));
              setProfileLoaded(true);
            } else if (isGoogleSignIn) {
              // A successful Google OAuth flow alone is not a Mood Log registration.
              // Never create a second diary from the login screen. The Auth identity
              // can still be used through explicit registration, with consent.
              if (auth.currentUser?.uid !== firebaseUser.uid) return;
              setGoogleRedirectError('No encontramos un perfil de Mood Log para la cuenta de Google que elegiste. Si ya tienes un diario, entra con el correo y el método originales. Si eres nuevo, selecciona «Crear una cuenta».');
              await signOut(auth);
            } else {
              // Keep basic profile initialization for email accounts only.
              const basicUserData = {
                email: firebaseUser.email,
                displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0],
                role: 'user',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              };

              try {
                await setDoc(doc(db, 'users', firebaseUser.uid), basicUserData, { merge: true });
                
              } catch (error) {
                console.error('Error creating basic profile:', getSafeAuthErrorCode(error));
              }

              // Crear el estado de la cuenta para la sesión actual
              const userDataWithAuth: User = {
                uid: firebaseUser.uid,
                authCreatedAt: firebaseUser.metadata.creationTime,
                email: firebaseUser.email,
                displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || null,
                role: 'user',
              };
              if (isMounted && currentRevision === authRevision) {
                setUser(userDataWithAuth);
                setProfileLoaded(true);
              }
            }
          } catch (error) {
            logSanitizedClientError('User profile load failed', error);
            if (isGoogleSignIn) {
              if (isMounted && currentRevision === authRevision && auth.currentUser?.uid === firebaseUser.uid) {
                setGoogleRedirectError('No pudimos cargar tu diario. Revisa tu conexión e intenta de nuevo.');
                await signOut(auth);
              }
              return;
            }
            // En caso de error, usar datos básicos de Firebase Auth
            const userData: User = {
              uid: firebaseUser.uid,
              authCreatedAt: firebaseUser.metadata.creationTime,
              email: firebaseUser.email,
              displayName: firebaseUser.displayName,
              role: 'user',
            };
            if (isMounted && currentRevision === authRevision) {
              setUser(userData);
              setProfileLoaded(true);
            }
          }
        } else {
          // Usuario no autenticado
          if (isMounted && currentRevision === authRevision) {
            setUser(null);
            setProfileLoaded(false);
          }
        }
      } catch (error) {
        logSanitizedClientError('Authentication state update failed', error);
        if (isMounted && currentRevision === authRevision) setUser(null);
      } finally {
        if (isMounted && currentRevision === authRevision) {
          setLoading(false);
        }
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    try {
      setLoading(true);
      await signInWithEmailAndPassword(auth, email, password);
      // Trackear login exitoso
      analyticsEvents.userLogin('email');
    } catch (error: any) {
      setLoading(false);
      throw new Error(getAuthErrorMessage(error));
    }
  };

  const signUp = async (
    email: string,
    password: string,
    confirmedAdult: boolean,
    acceptedLegalDocuments: boolean,
  ) => {
    if (!confirmedAdult) {
      throw new Error('Confirma que tienes 18 años o más para crear una cuenta.');
    }
    if (!acceptedLegalDocuments) {
      throw new Error('Confirma la aceptación de los términos y el aviso de privacidad.');
    }

    try {
      setLoading(true);
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);

      // Crear perfil del usuario en Firestore
      const userData = {
        email: email,
        displayName: email.split('@')[0],
        role: 'user',
        adultEligibility: {
          isAdult: true,
          version: ADULT_ELIGIBILITY_VERSION,
          attestedAt: serverTimestamp(),
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'users', userCredential.user.uid), userData, { merge: true });
      await recordCurrentLegalAcceptance();
      const attestedAt = new Date();
      setUser((currentUser) => currentUser ? {
        ...currentUser,
        adultEligibility: {
          isAdult: true,
          version: ADULT_ELIGIBILITY_VERSION,
          attestedAt,
        },
      } : currentUser);

      // Trackear registro exitoso
      analyticsEvents.userSignUp('email');

      // El loading se manejará automáticamente por onAuthStateChanged
    } catch (error: any) {
      setLoading(false);
      // Manejar específicamente el error de email ya existente
      if (error.code === 'auth/email-already-in-use') {
        throw new Error('Ya existe una cuenta con este email. ¿Quieres iniciar sesión?');
      }
      if (error instanceof Error && !('code' in error)) throw error;
      throw new Error(getRegistrationErrorMessage(error));
    }
  };

  const signInWithGoogle = async () => {
    setGoogleRedirectError(null);
    try {
      setLoading(true);
      const provider = new GoogleAuthProvider();
      // The Firebase window must be the only popup opened for this tap.
      provider.setCustomParameters({ prompt: 'select_account' });

      if (useGoogleRedirectForLogin) {
        try {
          markGoogleRedirect(window.sessionStorage);
        } catch {
          throw new Error('No se pudo preparar el acceso en este dispositivo. Abre Mood Log en Safari.');
        }
        return await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
      }
      await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      
      // La lógica de verificación de perfil se maneja en onAuthStateChanged
    } catch (error: any) {
      if (useGoogleRedirectForLogin) {
        try { clearGoogleRedirect(window.sessionStorage); } catch { /* Storage unavailable. */ }
      }
      console.error('Google sign-in failed:', getSafeAuthErrorCode(error));
      setLoading(false);
      
      if (error.code === 'auth/popup-blocked') {
        throw new Error('No se pudo abrir la ventana de Google. Si estás usando el ícono de inicio en iPhone, abre mood-log-app-main.vercel.app en Safari y entra con tu misma cuenta.');
      } else if (error.code === 'auth/popup-closed-by-user') {
        throw new Error('Cerraste la ventana de Google. Puedes volver a intentar.');
      } else if (error.code === 'auth/cancelled-popup-request') {
        throw new Error('Solicitud cancelada. Por favor, intenta de nuevo.');
      }

      if (error instanceof Error && !('code' in error)) throw error;
      
      throw new Error(getGoogleSignInErrorMessage(error));
    }
  };

  const signUpWithGoogle = async (confirmedAdult: boolean, acceptedLegalDocuments: boolean) => {
    if (!confirmedAdult) {
      throw new Error('Confirma que tienes 18 años o más para crear una cuenta.');
    }
    if (!acceptedLegalDocuments) {
      throw new Error('Confirma la aceptación de los términos y el aviso de privacidad.');
    }

    googleRegistrationInProgress.current = true;
    try {
      setLoading(true);
      const provider = new GoogleAuthProvider();
      // The Firebase window must be the only popup opened for this tap.
      provider.setCustomParameters({ prompt: 'select_account' });

      const result = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      
      const registrationUser = result.user;
      const requireSameSession = () => {
        if (auth.currentUser !== registrationUser) {
          throw new Error('La sesión cambió. Vuelve a iniciar sesión.');
        }
      };
      requireSameSession();
      const profileRef = doc(db, 'users', registrationUser.uid);
      const userDoc = await getDoc(profileRef);
      requireSameSession();
      const profile = userDoc.data() ?? {};
      let adultEligibility = profile.adultEligibility;

      if (!hasCurrentAdultEligibilityMarker(adultEligibility)) {
        adultEligibility = {
          isAdult: true,
          version: ADULT_ELIGIBILITY_VERSION,
          attestedAt: new Date(),
        };
        await setDoc(profileRef, {
          ...(!userDoc.exists() ? {
            email: registrationUser.email,
            displayName: registrationUser.displayName || registrationUser.email?.split('@')[0] || 'Mi diario',
            role: 'user',
            createdAt: serverTimestamp(),
          } : {}),
          adultEligibility: { ...adultEligibility, attestedAt: serverTimestamp() },
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }

      requireSameSession();
      await recordCurrentLegalAcceptance();
      requireSameSession();
      setUser(toSessionUser(registrationUser, { ...profile, adultEligibility }));
      setProfileLoaded(true);
      setLoading(false);
    } catch (error: any) {
      console.error('Google sign-up failed:', getSafeAuthErrorCode(error));
      setLoading(false);
      
      if (error.code === 'auth/popup-blocked') {
        throw new Error('No se pudo abrir la ventana de Google. Si estás usando el ícono de inicio en iPhone, abre mood-log-app-main.vercel.app en Safari y entra con tu misma cuenta.');
      } else if (error.code === 'auth/popup-closed-by-user') {
        throw new Error('Cerraste la ventana de Google. Puedes volver a intentar.');
      } else if (error.code === 'auth/cancelled-popup-request') {
        throw new Error('Solicitud cancelada. Por favor, intenta de nuevo.');
      }
      
      if (error instanceof Error && !('code' in error)) throw error;
      throw new Error(getGoogleSignInErrorMessage(error));
    } finally {
      googleRegistrationInProgress.current = false;
    }
  };

  const retryLegalAcceptance = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Inicia sesión nuevamente para reintentar.');

    const profileRef = doc(db, 'users', currentUser.uid);
    const profileSnapshot = await getDoc(profileRef);
    if (!hasCurrentAdultEligibilityMarker(profileSnapshot.data()?.adultEligibility)) {
      throw new Error('Confirma tu edad en la pantalla correspondiente antes de aceptar los documentos.');
    }
    if (auth.currentUser !== currentUser) throw new Error('La sesión cambió. Vuelve a iniciar sesión.');
    await recordCurrentLegalAcceptance();
    if (auth.currentUser !== currentUser) throw new Error('La sesión cambió. Vuelve a iniciar sesión.');
    setUser(toSessionUser(currentUser, profileSnapshot.data() ?? {}));
    setProfileLoaded(true);
    setLoading(false);
  };

  const confirmAdultEligibility = async (confirmedAdult: boolean) => {
    if (!confirmedAdult) {
      throw new Error('Confirma que tienes 18 años o más para continuar.');
    }
    if (!user) {
      throw new Error('Inicia sesión para confirmar tu elegibilidad.');
    }
    if (hasCurrentAdultEligibility(user)) return;

    const attestedAt = new Date();
    await saveAdultEligibility(user.uid);

    if (auth.currentUser?.uid !== user.uid) throw new Error('La sesión cambió. Vuelve a intentarlo.');
    setUser((currentUser) => currentUser?.uid === user.uid ? {
      ...currentUser,
      adultEligibility: {
        isAdult: true,
        version: ADULT_ELIGIBILITY_VERSION,
        attestedAt,
      },
    } : currentUser);
  };

  const logout = async () => {
    try {
      setLoading(true);
      await signOut(auth);
      // Trackear logout
      analyticsEvents.userLogout();
    } catch (error: any) {
      setLoading(false);
      throw new Error(getAuthErrorMessage(error));
    }
  };

  const updateUserProfile = async (name: string) => {
    const session = auth.currentUser;
    const uid = user?.uid;
    if (!uid || !session || session.uid !== uid) {
      throw new Error('La sesión cambió. Vuelve a iniciar sesión.');
    }

    const displayName = name.trim();
    if (!displayName || displayName.length > 120) {
      throw new Error('Usa entre 1 y 120 caracteres.');
    }

    // Update only the editable field. Never send the account email or legacy profile data.
    await updateDoc(doc(db, 'users', uid), { displayName, updatedAt: serverTimestamp() });
    if (auth.currentUser !== session) {
      throw new Error('La sesión cambió. Vuelve a iniciar sesión.');
    }

    setUser((current) => current?.uid === uid ? { ...current, displayName } : current);
  };

  const effectiveLoading = forceLoadingFalse ? false : loading;
  const value: AuthContextType = {
    user,
    loading: effectiveLoading,
    profileLoaded,
    googleRedirectError,
    signIn,
    signUp,
    signInWithGoogle,
    signUpWithGoogle,
    retryLegalAcceptance,
    confirmAdultEligibility,
    logout,
    updateUserProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
