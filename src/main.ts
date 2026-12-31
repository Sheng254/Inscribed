import { mount } from 'svelte';
import './styles/base.css';
import App from './ui/App.svelte';
const app = document.getElementById('app')!;
app.replaceChildren();
mount(App, { target: app });
