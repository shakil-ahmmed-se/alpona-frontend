import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ToastProvider } from './shared/ui/ToastProvider';

createRoot(document.getElementById('root')!).render(<ToastProvider><App /></ToastProvider>);
