import { render } from 'preact';
import '@/styles/app.css';
import { PopupApp } from './App';

render(<PopupApp />, document.getElementById('app')!);
