import React from 'react';
import {createRoot} from 'react-dom/client';
import {PythonRunner} from './live/PythonRunner';
import './index.css';
function RuntimeCheck(){return <main dir="rtl" style={{maxWidth:820,margin:'32px auto',padding:16,fontFamily:'Tahoma,sans-serif'}}><h1 style={{fontSize:24,marginBottom:12}}>بررسی اجرای کد نووا</h1><p style={{lineHeight:2,marginBottom:20}}>این نمونه از همان اجراکنندهٔ درس استفاده می‌کند و بدون ورود اجرا می‌شود. اجرای کد در مرورگر خودتان است و چیزی در حساب آموزشی ذخیره نمی‌شود.</p><PythonRunner label="نمونهٔ اجرای پایتون" initialCode={'print("سلام نووا")\nfor i in range(3):\n    print(i)'} /><p style={{marginTop:16}}>خروجی صحیح: سلام نووا، سپس ۰، ۱ و ۲ در سطرهای جدا.</p></main>}
createRoot(document.getElementById('root')!).render(<RuntimeCheck/>);
