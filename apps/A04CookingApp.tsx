import React, { useState } from 'react';
import { CookingPot, ForkKnife, CheckCircle } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import BackButton from '../components/os/BackButton';
import TokenImg from '../components/os/TokenImg';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { recentCookedDish } from '../utils/homeRecords';
import { INGREDIENTS, SEASONINGS, makeDish, type Dish } from './room3d/cooking.js';
import { serveCookedDish } from './a04/cookingRecord';
import './a04/cooking.css';
import cookingArt from '../assets/art/cooking.webp';
import cookingIcon from '../assets/art/icon-cooking.png';
import eggArt from '../assets/art/ing-egg.png';
import tomatoArt from '../assets/art/ing-tomato.png';
import riceArt from '../assets/art/ing-rice.png';
import mushroomArt from '../assets/art/ing-mushroom.png';
import greensArt from '../assets/art/ing-greens.png';
import saltArt from '../assets/art/season-salt.png';
import pepperArt from '../assets/art/season-pepper.png';
import soyArt from '../assets/art/season-soy.png';
import sugarArt from '../assets/art/season-sugar.png';

type Stage = 'select' | 'cooking' | 'cooked' | 'plated' | 'served';
const steps: Stage[] = ['select', 'cooking', 'cooked', 'plated', 'served'];
const stageNames = ['备菜', '下锅', '出锅', '装盘', '上桌'];
const ingredientArt: Record<string, string> = {
    egg: eggArt, tomato: tomatoArt, rice: riceArt, mushroom: mushroomArt, greens: greensArt,
    salt: saltArt, pepper: pepperArt, soy: soyArt, sugar: sugarArt,
};

const A04CookingApp: React.FC = () => {
    const { characters, updateCharacter, closeApp } = useOS();
    const [characterId, setCharacterId] = useState<string | null>(null);
    const [ingredients, setIngredients] = useState<string[]>([]);
    const [seasonings, setSeasonings] = useState<string[]>([]);
    const [stage, setStage] = useState<Stage>('select');
    const [dish, setDish] = useState<Dish | null>(null);
    const [error, setError] = useState('');
    const character = characters.find(item => item.id === characterId);
    const latest = recentCookedDish(character?.home3D);
    const reset = () => { setIngredients([]); setSeasonings([]); setDish(null); setStage('select'); setError(''); };
    const leave = () => { setCharacterId(null); reset(); };
    useLocalBackHandler(() => { leave(); return true; }, 20, characterId !== null);
    const toggle = (id: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => setter(selected => selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id]);
    const start = () => {
        try { setDish(makeDish(ingredients, seasonings)); setStage('cooking'); setError(''); }
        catch (cause) { setError(cause instanceof Error ? cause.message : '做菜失败，请重试。'); }
    };
    const serve = () => {
        if (!character || !dish || stage !== 'plated') return;
        updateCharacter(character.id, current => ({ home3D: serveCookedDish(current.home3D, dish, current.name) }));
        setStage('served');
    };
    return <div className="a04-cooking" data-testid="a04-cooking-app">
        <header className="a04-header"><BackButton onClick={character ? leave : closeApp} /><img src={cookingIcon} alt="" className="a04-header-icon" /><h1>{character ? `${character.name}的厨房` : '-伴餐链路'}</h1></header>
        {!character ? <main className="a04-body"><img src={cookingArt} alt="" className="a04-hero" /><h2>和谁一起开始伴餐？</h2><div className="a04-people">{characters.map(item => <button type="button" key={item.id} onClick={() => { reset(); setCharacterId(item.id); }}>
            {item.avatar && <TokenImg value={item.avatar} alt="" />}<span>{item.name}</span></button>)}</div>{!characters.length && <p>还没有角色，请先到塑灵添加角色。</p>}</main> : <main className="a04-body">
            <div className="a04-progress" aria-label="伴餐进度">{steps.map((step, index) => <span key={step} className={steps.indexOf(stage) >= index ? 'active' : ''}>{stageNames[index]}</span>)}</div>
            <section className="a04-board" data-stage={stage} aria-live="polite"><div className="a04-plate-illustration">{stage === 'select' ? <CookingPot weight="thin" /> : stage === 'cooking' ? <CookingPot weight="fill" /> : stage === 'cooked' ? <CookingPot weight="duotone" /> : stage === 'plated' ? <ForkKnife weight="duotone" /> : <ForkKnife weight="duotone" />}</div>
                <h2>{dish?.name ?? '今天做什么？'}</h2>{dish && <p>{dish.description}</p>}{stage === 'served' && dish && <p className="a04-feedback"><CheckCircle weight="fill" />{character.name}：{dish.feedback}</p>}</section>
            {stage === 'select' && <><section className="a04-options"><h3>食材</h3><div className="a04-chips">{INGREDIENTS.map(([id, label]) => <button type="button" key={id} aria-pressed={ingredients.includes(id)} onClick={() => toggle(id, setIngredients)}>{ingredientArt[id] && <img src={ingredientArt[id]} alt="" className="a04-chip-art" aria-hidden="true" />}{label}</button>)}</div></section>
                <section className="a04-options"><h3>调料</h3><div className="a04-chips">{SEASONINGS.map(([id, label]) => <button type="button" key={id} aria-pressed={seasonings.includes(id)} onClick={() => toggle(id, setSeasonings)}>{ingredientArt[id] && <img src={ingredientArt[id]} alt="" className="a04-chip-art" aria-hidden="true" />}{label}</button>)}</div></section></>}
            {error && <p role="alert" className="a04-error">{error}</p>}
            <div className="a04-actions">{stage === 'select' && <button type="button" className="a04-primary" disabled={!ingredients.length} onClick={start}>下锅</button>}
                {stage === 'cooking' && <button type="button" className="a04-primary" onClick={() => setStage('cooked')}>出锅</button>}
                {stage === 'cooked' && <button type="button" className="a04-primary" onClick={() => setStage('plated')}>装盘</button>}
                {stage === 'plated' && <button type="button" className="a04-primary" onClick={serve}>上桌</button>}
                {stage === 'served' && <button type="button" className="a04-primary" onClick={reset}>再做一道</button>}</div>
            {latest && <aside className="a04-latest">最近上桌 <strong>{latest.name}</strong></aside>}
        </main>}
    </div>;
};
export default A04CookingApp;
