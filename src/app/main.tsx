import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../shared/fonts.css';
import './styles.css';
import { App } from './App';
import { BRAND } from '../shared/config';

document.title = BRAND.name;
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
