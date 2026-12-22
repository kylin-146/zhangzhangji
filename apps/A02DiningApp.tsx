import React, { useState } from 'react';
import { useOS } from '../context/OSContext';
import type { CharacterProfile } from '../types';
import BackButton from '../components/os/BackButton';
import TokenImg from '../components/os/TokenImg';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { recentCookedDish } from '../utils/homeRecords';
import { CharacterScene, scenePortrait } from './a02/CharacterScene';
// The existing 3D cooking flow is JavaScript; this scene shares its recipe rules and labels.
// @ts-ignore — legacy JavaScript module has no TypeScript declaration.
import { INGREDIENTS, SEASONINGS, makeDish } from './room3d/cooking.js';
import './a02/A02Scenes.css';

type Dish = { name: string; description: string; feedback: string };
const dishOf = (ingredients: string[], seasonings: string[]): Dish => makeDish(ingredients, seasonings);
const ingredientOptions = INGREDIENTS as [string, string][];
const seasoningOptions = SEASONINGS as [string, string][];
type Step = 'choosing' | 'cooking' | 'served';


const A02DiningApp: React.FC = () => {
    const { characters, closeApp } = useOS();
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [ingredients, setIngredients] = useState<string[]>([]);
    const [seasonings, setSeasonings] = useState<string[]>([]);
    const [step, setStep] = useState<Step>('choosing');
    const [response, setResponse] = useState('');
    const [servedDish, setServedDish] = useState<Dish | null>(null);
    const character = characters.find(item => item.id === selectedId);
    const cookedAtHome = recentCookedDish(character?.home3D);
    const leave = () => { setSelectedId(null); setStep('choosing'); setResponse(''); setServedDish(null); };
    useLocalBackHandler(() => { leave(); return true; }, 20, selectedId !== null);
    const choose = (item: CharacterProfile) => { setSelectedId(item.id); setIngredients([]); setSeasonings([]); setStep('choosing'); setResponse(''); setServedDish(null); };
    const toggle = (value: string, selected: string[], set: React.Dispatch<React.SetStateAction<string[]>>) => set(selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value]);

    return <div className="a02-app" data-testid="a02-dining-app">
        <header className="a02-header"><BackButton onClick={character ? leave : closeApp} className="a02-back" /><h1>{character ? `和${character.name}一起吃饭` : '一起吃饭'}</h1></header>
        {!character ? <div className="a02-list">{characters.length ? characters.map(item => <button type="button" key={item.id} onClick={() => choose(item)}>
            {scenePortrait(item) && <TokenImg value={scenePortrait(item)} alt="" />}<span>{item.name}</span></button>) : <p>还没有角色，请先到神经链接添加角色。</p>}</div> :
        <main className="a02-content">
            <div className="a02-stage a02-stage-dining"><CharacterScene character={character} /></div>
            <div className="a02-seats"><span>{character.name}</span><span>你</span></div>
            <div className="a02-table"><div className="a02-plate" role="img" aria-label={step === 'served' ? servedDish?.name : '空餐盘'}>{step === 'served' ? servedDish?.name : '待上菜'}</div></div>
            {step === 'choosing' && cookedAtHome && <div className="a02-panel a02-form"><p>家园最近做的：{cookedAtHome.name}</p><button className="a02-primary" type="button" onClick={() => { setServedDish(cookedAtHome); setResponse(cookedAtHome.feedback); setStep('served'); }}>一起吃这道菜</button></div>}
            {step === 'choosing' && <section className="a02-panel a02-form"><h2>选食材</h2><div className="a02-choice">{ingredientOptions.map(([id, name]) => <button key={id} type="button" aria-pressed={ingredients.includes(id)} onClick={() => toggle(id, ingredients, setIngredients)}>{name}</button>)}</div>
                <h2>选调料</h2><div className="a02-choice">{seasoningOptions.map(([id, name]) => <button key={id} type="button" aria-pressed={seasonings.includes(id)} onClick={() => toggle(id, seasonings, setSeasonings)}>{name}</button>)}</div>
                <button className="a02-primary" type="button" disabled={!ingredients.length} onClick={() => setStep('cooking')}>下锅</button></section>}
            {step === 'cooking' && <section className="a02-panel a02-form"><p>正在烹饪：{dishOf(ingredients, seasonings).name}</p><button className="a02-primary" type="button" onClick={() => { const dish = dishOf(ingredients, seasonings); setServedDish(dish); setStep('served'); setResponse(dish.feedback); }}>出锅上桌</button></section>}
            {step === 'served' && <section className="a02-panel a02-form"><p aria-live="polite">{character.name}：{response}</p><button className="a02-primary" type="button" onClick={() => { setStep('choosing'); setResponse(''); setServedDish(null); }}>再做一道</button></section>}
        </main>}
    </div>;
};
export default A02DiningApp;
