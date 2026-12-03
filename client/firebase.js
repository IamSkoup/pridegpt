import {initializeApp} from 'firebase/app';
import {getAuth,onAuthStateChanged,signInWithPopup,GoogleAuthProvider,signInWithEmailAndPassword,createUserWithEmailAndPassword,sendEmailVerification,sendPasswordResetEmail,signOut} from 'firebase/auth';
let auth;
export async function init(config){auth=getAuth(initializeApp(config));await new Promise(resolve=>{const off=onAuthStateChanged(auth,()=>{off();resolve();});});}
export async function token(){return auth.currentUser?.getIdToken();}
export async function action(mode,email,password){
 if(mode==='google')return signInWithPopup(auth,new GoogleAuthProvider());
 if(mode==='reset')return sendPasswordResetEmail(auth,email);
 if(mode==='register'){const r=await createUserWithEmailAndPassword(auth,email,password);await sendEmailVerification(r.user);return;}
 if(mode==='logout')return signOut(auth);
 return signInWithEmailAndPassword(auth,email,password);
}