import {handle,reply} from '../_shared/publicWeb.js';
export const onRequestPost = context => handle(context,'inspect');
export const onRequestOptions = () => reply({ok:false,error:'Use same-origin POST.'},405);
