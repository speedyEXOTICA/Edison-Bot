--Regeln von 2010, die der Core nicht per Schalter kennt (geladen nach utility.lua)
Edison={}

--LP-Kosten dürfen die LP nicht auf 0 bringen
local check_lp_cost=Duel.CheckLPCost
function Duel.CheckLPCost(tp,cost,...)
	return check_lp_cost(tp,cost>0 and cost+1 or cost,...)
end

--Beschwörung während der Auflösung eines Effekts: kann nicht annulliert werden
function Edison.ProtectSummon(c)
	for _,t in ipairs{{EFFECT_CANNOT_DISABLE_SUMMON,EVENT_SUMMON_SUCCESS},{EFFECT_CANNOT_DISABLE_SPSUMMON,EVENT_SPSUMMON_SUCCESS}} do
		local e1=Effect.CreateEffect(c)
		e1:SetType(EFFECT_TYPE_SINGLE)
		e1:SetProperty(EFFECT_FLAG_CANNOT_DISABLE+EFFECT_FLAG_UNCOPYABLE)
		e1:SetCode(t[1])
		c:RegisterEffect(e1,true)
		local e2=Effect.CreateEffect(c)
		e2:SetType(EFFECT_TYPE_SINGLE+EFFECT_TYPE_CONTINUOUS)
		e2:SetProperty(EFFECT_FLAG_CANNOT_DISABLE+EFFECT_FLAG_UNCOPYABLE)
		e2:SetCode(t[2])
		e2:SetOperation(function(e) e1:Reset() e:Reset() end)
		c:RegisterEffect(e2,true)
	end
end

--Pflicht-Auslöser einer Phase aktivieren sich erneut, wenn ihre Aktivierung annulliert wurde
local ge=Effect.GlobalEffect()
ge:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS)
ge:SetCode(EVENT_CHAIN_NEGATED)
ge:SetOperation(function(e,tp,eg,ep,ev,re,r,rp)
	if not re or not re:IsHasType(EFFECT_TYPE_TRIGGER_F) or (re:GetCode()&0xfffff000)~=EVENT_PHASE then return end
	local c=re:GetHandler()
	if c:IsOriginalCode(48092532) then return end --D.D. Survivor: laut Ruling kein zweiter Versuch
	if c:IsType(TYPE_SPIRIT) and re:GetCode()==EVENT_PHASE+PHASE_END then
		c:RegisterFlagEffect(FLAG_SPIRIT_RETURN,RESETS_STANDARD_PHASE_END,0,1)
	else
		local left,max=re:GetCountLimit()
		if max>0 and left==0 then re:SetCountLimit(max)
		elseif max>0 then re:RestoreCountLimit(rp,1) end
	end
end)
Duel.RegisterEffect(ge,0)

--Während der Schadensberechnung darf nur eine Kette von Hand begonnen werden (Damage Step von 2010)
local FLAG_CALC_CHAIN=511009999
local gc=Effect.GlobalEffect()
gc:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS)
gc:SetCode(EVENT_CHAIN_END)
gc:SetCondition(function() return Duel.IsPhase(PHASE_DAMAGE_CAL) end)
gc:SetOperation(function() Duel.RegisterFlagEffect(0,FLAG_CALC_CHAIN,RESET_PHASE|PHASE_DAMAGE_CAL,0,1) end)
Duel.RegisterEffect(gc,0)
local gl=Effect.GlobalEffect()
gl:SetType(EFFECT_TYPE_FIELD)
gl:SetCode(EFFECT_CANNOT_ACTIVATE)
gl:SetProperty(EFFECT_FLAG_PLAYER_TARGET)
gl:SetTargetRange(1,1)
gl:SetCondition(function() return Duel.IsPhase(PHASE_DAMAGE_CAL) and not Duel.IsDamageCalculated() and Duel.GetCurrentChain()==0 and Duel.HasFlagEffect(0,FLAG_CALC_CHAIN) end)
gl:SetValue(function(e,re,tp) return re:IsHasType(EFFECT_TYPE_QUICK_O|EFFECT_TYPE_ACTIVATE) end)
Duel.RegisterEffect(gl,0)
